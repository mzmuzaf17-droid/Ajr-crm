-- S22 (D-38; AC-140, AC-141, AC-142): call script, undo of the last stage change, lost leads pool.

alter type public.lead_event_kind add value if not exists 'stage_undone';

-- AC-140: call script steps (admin writes, everyone reads).
create table public.call_script_steps (
  id uuid primary key default gen_random_uuid(),
  sort int not null default 0,
  title text not null check (length(trim(title)) between 1 and 120),
  body text not null default '' check (length(body) <= 2000),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger call_script_steps_touch before update on public.call_script_steps for each row execute function public.touch_updated_at();
alter table public.call_script_steps enable row level security;
create policy call_script_steps_read on public.call_script_steps for select to authenticated using (true);
grant select on public.call_script_steps to authenticated;

create or replace function public.admin_save_script_step(p_id uuid, p_title text, p_body text, p_sort int, p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
begin
  perform app_private.require_role('admin');
  if v is null then
    insert into public.call_script_steps (title, body, sort, is_active)
    values (trim(p_title), coalesce(p_body, ''), coalesce(p_sort, 0), coalesce(p_active, true)) returning id into v;
  else
    update public.call_script_steps set title = trim(p_title), body = coalesce(p_body, ''), sort = coalesce(p_sort, sort),
      is_active = coalesce(p_active, is_active) where id = v;
  end if;
  perform app_private.audit('settings_changed', 'call_script_steps', v, jsonb_build_object('title', p_title));
  return v;
end
$$;

-- AC-141: events of one transaction belong together (a stage change and the tasks it made or canceled).
alter table public.lead_events add column txid bigint not null default txid_current();

-- The lead as it was before its stage changed (first change of a transaction; only the latest kept).
create table app_private.lead_stage_snapshot (
  lead_id uuid not null references public.leads (id) on delete cascade,
  txid bigint not null,
  old jsonb not null,
  primary key (lead_id, txid)
);
alter table app_private.lead_stage_snapshot enable row level security;

create or replace function app_private.leads_stage_snapshot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.stage is distinct from old.stage then
    delete from app_private.lead_stage_snapshot where lead_id = old.id and txid <> txid_current();
    insert into app_private.lead_stage_snapshot (lead_id, txid, old) values (old.id, txid_current(), to_jsonb(old))
    on conflict do nothing;
  end if;
  return new;
end
$$;
revoke execute on function app_private.leads_stage_snapshot() from public;
create trigger leads_stage_snapshot before update of stage on public.leads
  for each row execute function app_private.leads_stage_snapshot();

create or replace function public.undo_stage_change(p_lead_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  e public.lead_events;
  o public.leads;
  s jsonb;
  t record;
begin
  if public.current_app_role() is null then
    perform app_private.fail('UNAUTHENTICATED', 'Tizimga qayta kiring');
  end if;
  select * into l from public.leads where id = p_lead_id;
  if not found or not public.lead_visible(l.room_id, l.assigned_to) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  select * into e from public.lead_events
  where lead_id = p_lead_id and kind in ('stage_changed', 'stage_undone', 'reopened', 'order_rejected')
  order by seq desc limit 1;
  if not found or e.kind <> 'stage_changed' then
    perform app_private.fail('UNDO_NOTHING', 'Qaytaradigan o''zgarish yo''q');
  end if;
  if e.data ->> 'to' = 'ordered' then
    perform app_private.fail('UNDO_NOT_ALLOWED', 'Buyurtmani qaytarib bo''lmaydi: uni ish boshqaruvchi tasdiqlaydi yoki qaytaradi');
  end if;
  if e.actor_id is distinct from auth.uid() then
    perform app_private.fail('UNDO_NOT_ALLOWED', 'Etapni faqat uni o''zgartirgan xodim qaytara oladi');
  end if;
  if e.created_at < now() - interval '30 seconds' then
    perform app_private.fail('UNDO_EXPIRED', '30 soniya o''tdi, endi qaytarib bo''lmaydi');
  end if;
  if exists (select 1 from public.lead_events x where x.lead_id = p_lead_id and x.seq > e.seq and x.txid <> e.txid) then
    perform app_private.fail('UNDO_STALE', 'Lidda keyin boshqa o''zgarish bo''ldi, qaytarib bo''lmaydi');
  end if;
  select old into s from app_private.lead_stage_snapshot where lead_id = p_lead_id and txid = e.txid;
  if s is null then
    perform app_private.fail('UNDO_NOTHING', 'Qaytaradigan o''zgarish yo''q');
  end if;
  l := app_private.lead_for_change(p_lead_id, null);
  o := jsonb_populate_record(null::public.leads, s);

  -- Tasks: cancel what the change created, reopen what it canceled (in this order: one open call task per lead).
  for t in select (x.data ->> 'task_id')::uuid as id from public.lead_events x
           where x.lead_id = p_lead_id and x.txid = e.txid and x.kind = 'task_created' loop
    update public.tasks set status = 'canceled' where id = t.id and status = 'open';
  end loop;
  for t in select (x.data ->> 'task_id')::uuid as id from public.lead_events x
           where x.lead_id = p_lead_id and x.txid = e.txid and x.kind = 'task_canceled' loop
    update public.tasks set status = 'open', done_at = null where id = t.id and status = 'canceled';
  end loop;

  update public.leads set stage = o.stage, lost_kind = o.lost_kind, refuse_reason_id = o.refuse_reason_id, lost_note = o.lost_note,
    duplicate_of = o.duplicate_of, closed_at = o.closed_at, no_answer_count = o.no_answer_count,
    no_answer_started_at = o.no_answer_started_at, attempts_count = o.attempts_count,
    first_attempt_at = o.first_attempt_at, last_attempt_at = o.last_attempt_at
  where id = p_lead_id;
  -- Not stage or first_attempt_at: their triggers do not run again.
  update public.leads set stage_changed_at = o.stage_changed_at, speed_work_minutes = o.speed_work_minutes where id = p_lead_id;
  perform app_private.event(p_lead_id, 'stage_undone', jsonb_build_object('from', e.data ->> 'to', 'to', o.stage));
  return app_private.bump(p_lead_id);
end
$$;

-- AC-142: lost leads pool — manager (own room) or admin gives lost leads to an operator again.
-- Reuses the same rules: "Qayta ochish" of change_stage and reassign_leads.
create or replace function public.reopen_to_operator(p_lead_ids uuid[], p_operator uuid, p_note text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  l public.leads;
  v_note text := 'Yo‘qotilganlar hovuzidan: ' || trim(coalesce(p_note, ''));
  n int := 0;
begin
  if length(trim(coalesce(p_note, ''))) < 3 then
    perform app_private.fail('REASON_REQUIRED', 'Sababni yozing (kamida 3 belgi)');
  end if;
  for l in select * from public.leads where id = any (p_lead_ids) for update loop
    if r = 'manager' and l.room_id is distinct from public.current_room_id() then
      perform app_private.fail('FORBIDDEN', 'Bu lid sizning xonangizda emas');
    end if;
    if l.stage <> 'lost' then
      perform app_private.fail('STAGE_NOT_LOST', 'Faqat yo''qotilgan lidni qayta ochish mumkin');
    end if;
    perform app_private.check_operator(p_operator, l.room_id);
    if l.assigned_to is null then
      update public.leads set assigned_to = p_operator, assigned_at = now() where id = l.id;
      perform app_private.event(l.id, 'assigned', jsonb_build_object('to', p_operator));
    end if;
    perform public.change_stage(l.id, 'no_answer', jsonb_build_object('reopen', true, 'note', v_note), null);
    if (select assigned_to from public.leads where id = l.id) is distinct from p_operator then
      perform public.reassign_leads(array[l.id], p_operator, v_note);
    end if;
    n := n + 1;
  end loop;
  return n;
end
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.admin_save_script_step(uuid, text, text, int, boolean)', 'public.undo_stage_change(uuid)',
                           'public.reopen_to_operator(uuid[], uuid, text)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', f);
    end if;
  end loop;
end
$$;

-- Funnel spans (AC-111) also follow an undo.
create or replace view public.v_stage_spans with (security_invoker = true) as
with entries as (
  select l.id as lead_id, l.room_id, l.assigned_to, l.created_at as lead_created_at,
         'new'::public.lead_stage as stage, l.created_at as entered_at, 0::bigint as seq
  from public.leads l
  union all
  select e.lead_id, l.room_id, l.assigned_to, l.created_at,
         case when e.kind::text in ('stage_changed', 'stage_undone') then (e.data ->> 'to')::public.lead_stage
              when e.kind::text = 'reopened' then 'no_answer'::public.lead_stage
              else 'callback'::public.lead_stage end,
         e.created_at, e.seq
  from public.lead_events e join public.leads l on l.id = e.lead_id
  -- kind as text: 'stage_undone' is added in this same migration (enum values cannot be used before commit).
  where e.kind::text in ('stage_changed', 'stage_undone', 'reopened', 'order_rejected')
)
select lead_id, room_id, assigned_to, lead_created_at, stage, entered_at, seq,
       lead(entered_at) over w as left_at,
       lead(stage) over w as next_stage
from entries
window w as (partition by lead_id order by entered_at, seq);
