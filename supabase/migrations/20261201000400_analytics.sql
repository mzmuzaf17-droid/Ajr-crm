-- S19 (D-38; AC-110, AC-111, AC-115): work-hour speed to lead, stage spans for the funnel, pinned note.

alter type public.lead_event_kind add value if not exists 'pinned_note_changed';

-- Stable order of events written in the same transaction (same created_at).
alter table public.lead_events add column seq bigint generated always as identity;
create index lead_events_stage_idx on public.lead_events (lead_id, created_at, seq)
  where kind in ('stage_changed', 'reopened', 'order_rejected');

-- AC-110: minutes inside working hours (app_settings.shifts.all, Asia/Tashkent), Monday to Saturday.
create or replace function public.work_minutes(p_from timestamptz, p_to timestamptz) returns numeric
language sql stable set search_path = '' as $$
  with w as (
    select coalesce((s.value -> 'all' ->> 'start')::time, '09:00') as ws,
           coalesce((s.value -> 'all' ->> 'end')::time, '21:00') as we
    from (select (select value from public.app_settings where key = 'shifts') as value) s
  ), d as (
    select g::date as day
    from generate_series((p_from at time zone 'Asia/Tashkent')::date, (p_to at time zone 'Asia/Tashkent')::date, interval '1 day') g
    where p_to > p_from and extract(isodow from g) <= 6
  )
  select coalesce(sum(greatest(0, extract(epoch from
           least(p_to, (d.day + w.we) at time zone 'Asia/Tashkent') - greatest(p_from, (d.day + w.ws) at time zone 'Asia/Tashkent')
         ) / 60)), 0)::numeric
  from d cross join w
$$;
revoke execute on function public.work_minutes(timestamptz, timestamptz) from public;
grant execute on function public.work_minutes(timestamptz, timestamptz) to authenticated;

create view public.v_lead_speed with (security_invoker = true) as
select l.id, l.room_id, l.assigned_to, l.created_at, l.first_attempt_at, l.stage,
       case when l.first_attempt_at is not null then public.work_minutes(l.created_at, l.first_attempt_at) end as work_minutes
from public.leads l;

-- AC-111: one row per stay in a stage; left_at / next_stage are null while the lead is still there.
create view public.v_stage_spans with (security_invoker = true) as
with entries as (
  select l.id as lead_id, l.room_id, l.assigned_to, l.created_at as lead_created_at,
         'new'::public.lead_stage as stage, l.created_at as entered_at, 0::bigint as seq
  from public.leads l
  union all
  select e.lead_id, l.room_id, l.assigned_to, l.created_at,
         case e.kind when 'stage_changed' then (e.data ->> 'to')::public.lead_stage
                     when 'reopened' then 'no_answer'::public.lead_stage
                     else 'callback'::public.lead_stage end,
         e.created_at, e.seq
  from public.lead_events e join public.leads l on l.id = e.lead_id
  where e.kind in ('stage_changed', 'reopened', 'order_rejected')
)
select lead_id, room_id, assigned_to, lead_created_at, stage, entered_at, seq,
       lead(entered_at) over w as left_at,
       lead(stage) over w as next_stage
from entries
window w as (partition by lead_id order by entered_at, seq);

grant select on public.v_lead_speed, public.v_stage_spans to authenticated;

-- AC-115: one pinned note per lead.
alter table public.leads add column pinned_note text check (length(pinned_note) <= 500);

create or replace function public.set_pinned_note(p_lead_id uuid, p_note text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, null);
  v text := nullif(trim(p_note), '');
begin
  if length(v) > 500 then
    perform app_private.fail('NOTE_TOO_LONG', 'Izoh 500 belgidan oshmasin');
  end if;
  if v is distinct from l.pinned_note then
    update public.leads set pinned_note = v where id = l.id;
    perform app_private.event(l.id, 'pinned_note_changed', jsonb_build_object('note', v));
  end if;
  return app_private.bump(l.id);
end
$$;
revoke execute on function public.set_pinned_note(uuid, text) from public;
grant execute on function public.set_pinned_note(uuid, text) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.set_pinned_note(uuid, text) from anon';
    execute 'revoke execute on function public.work_minutes(timestamptz, timestamptz) from anon';
  end if;
end
$$;

-- v_leads: same columns plus pinned_note.
create or replace view public.v_leads with (security_invoker = true) as
select
  l.id, l.customer_id, l.room_id, l.source_id, l.assigned_to, l.assigned_at, l.batch_id, l.stage, l.lost_kind,
  l.refuse_reason_id, l.lost_note, l.duplicate_of, l.full_name, l.region_id, l.district_id, l.street_address,
  l.landmark, l.product_interest, l.phone_invalid, l.is_returning, l.utm, l.ord_number, l.order_total, l.order_review,
  l.reviewed_by, l.reviewed_at, l.attempts_count, l.no_answer_count, l.first_attempt_at, l.last_attempt_at,
  l.no_answer_started_at, l.closed_at, l.last_activity_at, l.locked_by, l.locked_until, l.version, l.created_at,
  c.phone_masked,
  s.name as source_name,
  s.kind as source_kind,
  a.full_name as assignee_name,
  rm.name as room_name,
  rg.name as region_name,
  d.name as district_name,
  rr.name as refuse_reason_name,
  nt.id as next_task_id,
  nt.kind as next_task_kind,
  nt.due_at as next_task_at,
  nt.note as next_task_note,
  (nt.id is not null) as has_open_task,
  (l.stage in ('new', 'no_answer', 'callback') and l.assigned_to is not null and l.stage <> 'new' and nt.id is null) as is_red,
  case when l.stage = 'new' and l.first_attempt_at is null
    then floor(extract(epoch from now() - coalesce(l.assigned_at, l.created_at)) / 60)::int end as waiting_minutes,
  (l.stage in ('new', 'no_answer', 'callback')) as is_open,
  coalesce(ci.items_label, '') as items_label,
  coalesce(ci.items_total, 0)::bigint as cart_total,
  coalesce(ci.items_count, 0)::int as cart_lines,
  l.stage_changed_at,
  (case when l.stage = 'ordered' then coalesce(l.order_total, 0)
        when l.stage = 'lost' then 0
        else coalesce(ci.items_total, 0) end)::bigint as deal_value,
  coalesce(tg.tags, '[]'::jsonb) as tags,
  l.pinned_note
from public.leads l
join public.customers c on c.id = l.customer_id
left join public.sources s on s.id = l.source_id
left join public.profiles a on a.id = l.assigned_to
left join public.rooms rm on rm.id = l.room_id
left join public.regions rg on rg.id = l.region_id
left join public.districts d on d.id = l.district_id
left join public.refuse_reasons rr on rr.id = l.refuse_reason_id
left join lateral (
  select t.id, t.kind, t.due_at, t.note from public.tasks t
  where t.lead_id = l.id and t.status = 'open'
  order by t.due_at limit 1
) nt on true
left join lateral (
  select string_agg(p.name || ' × ' || li.qty, ', ' order by p.sort) as items_label,
         sum(li.qty * li.unit_price) as items_total,
         count(*) as items_count
  from public.lead_items li join public.products p on p.id = li.product_id
  where li.lead_id = l.id
) ci on true
left join lateral (
  select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'color', g.color) order by g.sort, g.name) as tags
  from public.lead_tags lt join public.tags g on g.id = lt.tag_id
  where lt.lead_id = l.id
) tg on true;

