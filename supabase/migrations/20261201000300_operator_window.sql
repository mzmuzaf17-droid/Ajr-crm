-- S18 operator window (D-37; AC-101, AC-103, AC-104, AC-105):
-- time in stage, kanban column totals, lead tags, private saved filters.

alter type public.lead_event_kind add value if not exists 'tags_changed';

-- AC-104: when the lead entered its current stage.
alter table public.leads add column stage_changed_at timestamptz not null default now();
update public.leads l set stage_changed_at = coalesce(
  (select max(e.created_at) from public.lead_events e where e.lead_id = l.id and e.kind in ('stage_changed', 'reopened')),
  l.created_at);

create or replace function app_private.leads_stage_time() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.stage is distinct from old.stage then
    new.stage_changed_at := now();
  end if;
  return new;
end
$$;
revoke execute on function app_private.leads_stage_time() from public;
create trigger leads_stage_time before update of stage on public.leads
  for each row execute function app_private.leads_stage_time();

-- AC-105: tags (admin keeps the list; whoever may change the lead sets them).
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  color text not null default '#7C3AED' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index tags_name_idx on public.tags (lower(name));
create trigger tags_touch before update on public.tags for each row execute function public.touch_updated_at();

create table public.lead_tags (
  lead_id uuid not null references public.leads (id) on delete cascade,
  tag_id uuid not null references public.tags (id),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  primary key (lead_id, tag_id)
);
create index lead_tags_tag_idx on public.lead_tags (tag_id);

-- AC-101: saved filters, private to their owner.
create table public.saved_filters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  query text not null check (length(query) <= 500),
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

alter table public.tags enable row level security;
alter table public.lead_tags enable row level security;
alter table public.saved_filters enable row level security;
create policy tags_read on public.tags for select to authenticated using (true);
create policy lead_tags_read on public.lead_tags for select to authenticated using (public.can_see_lead(lead_id));
create policy saved_filters_read on public.saved_filters for select to authenticated using (owner_id = (select auth.uid()));
-- Writes only through the functions below.
grant select on public.tags, public.lead_tags, public.saved_filters to authenticated;

create or replace function public.admin_save_tag(p_id uuid, p_name text, p_color text, p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
begin
  perform app_private.require_role('admin');
  if v is null then
    insert into public.tags (name, color, is_active) values (trim(p_name), coalesce(p_color, '#7C3AED'), coalesce(p_active, true))
    returning id into v;
  else
    update public.tags set name = trim(p_name), color = coalesce(p_color, color), is_active = coalesce(p_active, is_active)
    where id = v;
  end if;
  perform app_private.audit('settings_changed', 'tags', v, jsonb_build_object('name', p_name));
  return v;
exception when unique_violation then
  perform app_private.fail('DUPLICATE', 'Bunday teg bor');
  return null;
end
$$;

create or replace function public.set_lead_tags(p_lead_id uuid, p_tag_ids uuid[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, null);
  v_before text[];
  v_after text[];
begin
  if exists (select 1 from unnest(coalesce(p_tag_ids, '{}')) t(id)
             where not exists (select 1 from public.tags g where g.id = t.id and g.is_active)) then
    perform app_private.fail('TAG_NOT_FOUND', 'Teg topilmadi');
  end if;
  select coalesce(array_agg(g.name order by g.name), '{}') into v_before
  from public.lead_tags lt join public.tags g on g.id = lt.tag_id where lt.lead_id = l.id;
  delete from public.lead_tags where lead_id = l.id and not (tag_id = any (coalesce(p_tag_ids, '{}')));
  insert into public.lead_tags (lead_id, tag_id, created_by)
  select l.id, t.id, auth.uid() from unnest(coalesce(p_tag_ids, '{}')) t(id)
  on conflict do nothing;
  select coalesce(array_agg(g.name order by g.name), '{}') into v_after
  from public.lead_tags lt join public.tags g on g.id = lt.tag_id where lt.lead_id = l.id;
  if v_before is distinct from v_after then
    perform app_private.event(l.id, 'tags_changed', jsonb_build_object('from', to_jsonb(v_before), 'to', to_jsonb(v_after)));
  end if;
  return app_private.bump(l.id);
end
$$;

create or replace function public.save_filter(p_name text, p_query text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  if public.current_app_role() is null then
    perform app_private.fail('UNAUTHENTICATED', 'Tizimga qayta kiring');
  end if;
  update public.saved_filters set query = p_query where owner_id = auth.uid() and name = trim(p_name) returning id into v;
  if v is null then
    if (select count(*) from public.saved_filters where owner_id = auth.uid()) >= 10 then
      perform app_private.fail('FILTER_LIMIT', 'Ko''pi bilan 10 ta filtr saqlash mumkin. Avval keraksizini o''chiring');
    end if;
    insert into public.saved_filters (owner_id, name, query) values (auth.uid(), trim(p_name), p_query) returning id into v;
  end if;
  return v;
end
$$;

create or replace function public.delete_filter(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.saved_filters where id = p_id and owner_id = auth.uid();
  if not found then
    perform app_private.fail('NOT_FOUND', 'Filtr topilmadi');
  end if;
end
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.admin_save_tag(uuid, text, text, boolean)', 'public.set_lead_tags(uuid, uuid[])',
                           'public.save_filter(text, text)', 'public.delete_filter(uuid)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', f);
    end if;
  end loop;
end
$$;

-- v_leads: same columns plus stage_changed_at, deal_value (AC-103) and tags.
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
  coalesce(tg.tags, '[]'::jsonb) as tags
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

