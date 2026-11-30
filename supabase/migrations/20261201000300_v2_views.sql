-- Every number on screen comes from these views/functions (security_invoker: RLS of the caller applies).

create view public.v_leads with (security_invoker = true) as
select
  l.id, l.stage, l.attempts, l.lost_reason, l.lost_note, l.note, l.is_repeat, l.owner_id,
  l.created_at, l.stage_changed_at, l.first_call_at, l.contacted_at, l.confirmed_at, l.closed_at, l.updated_at,
  l.stage in ('new', 'no_answer', 'talked', 'thinking') as is_open,
  c.id as customer_id, c.full_name, c.phone_masked, c.phone_last4, c.region, c.address,
  l.product_id, p.name as product_name,
  l.source_id, s.name as source_name, s.kind as source_kind,
  t.id as next_task_id, t.kind as next_task_kind, t.due_at as next_due,
  o.id as order_id, o.total as order_total
from public.leads l
join public.customers c on c.id = l.customer_id
join public.sources s on s.id = l.source_id
left join public.products p on p.id = l.product_id
left join lateral (
  select id, kind, due_at from public.tasks
  where lead_id = l.id and done_at is null and canceled_at is null
  order by due_at limit 1
) t on true
left join public.orders o on o.lead_id = l.id and o.status = 'confirmed';

create view public.v_tasks with (security_invoker = true) as
select
  t.id, t.lead_id, t.kind, t.title, t.due_at, t.assignee_id, t.created_at,
  case
    when t.due_at < now() then 'overdue'
    when t.due_at < ((date_trunc('day', now() at time zone 'Asia/Tashkent') + interval '1 day') at time zone 'Asia/Tashkent') then 'today'
    else 'later'
  end as bucket,
  l.stage, l.attempts, c.full_name, c.phone_masked, p.name as product_name
from public.tasks t
left join public.leads l on l.id = t.lead_id
left join public.customers c on c.id = l.customer_id
left join public.products p on p.id = l.product_id
where t.done_at is null and t.canceled_at is null;

create view public.v_orders with (security_invoker = true) as
select
  o.id, o.lead_id, o.total, o.address, o.delivery_date, o.note, o.created_by, o.confirmed_at,
  l.source_id, l.product_id, c.full_name,
  (select coalesce(sum(qty), 0) from public.order_items i where i.order_id = o.id)::int as qty
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
where o.status = 'confirmed';

create view public.v_lead_events with (security_invoker = true) as
select e.id, e.lead_id, e.kind, e.from_stage, e.to_stage, e.note, e.data, e.created_at, e.actor_id, u.full_name as actor_name
from public.lead_events e
left join public.users u on u.id = e.actor_id;

grant select on public.v_leads, public.v_tasks, public.v_orders, public.v_lead_events to authenticated;

-- Local (Tashkent) month start for a date, as an instant.
create or replace function public.local_month_bounds(p_day date)
returns table (starts timestamptz, ends timestamptz)
language sql stable set search_path = '' as $$
  select (date_trunc('month', p_day::timestamp) at time zone 'Asia/Tashkent'),
         ((date_trunc('month', p_day::timestamp) + interval '1 month') at time zone 'Asia/Tashkent')
$$;

-- Dashboard (docs/loyiha.md 4.1). Pay: an operator sees their own; admin sees all confirmed sales.
create or replace function public.dashboard(p_day date default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with b as (
    select * from public.local_month_bounds(coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date))
  ),
  mo as (
    select o.* from public.v_orders o, b where o.confirmed_at >= b.starts and o.confirmed_at < b.ends
  ),
  ml as (
    select l.* from public.v_leads l, b where l.created_at >= b.starts and l.created_at < b.ends
  ),
  mine as (
    select coalesce(sum(total), 0)::bigint as sales from mo
    where public.current_app_role() = 'admin' or created_by = auth.uid()
  )
  select jsonb_build_object(
    'month_start', (select starts from b),
    'confirmed_count', (select count(*) from mo),
    'confirmed_sum', (select coalesce(sum(total), 0) from mo),
    'open_leads', (select count(*) from public.v_leads where is_open),
    'tasks_overdue', (select count(*) from public.v_tasks where bucket = 'overdue'),
    'tasks_today', (select count(*) from public.v_tasks where bucket = 'today'),
    'leads_month', (select count(*) from ml),
    'confirmed_of_month_leads', (select count(*) from ml where confirmed_at is not null),
    'new_uncalled', (select count(*) from public.v_leads where stage = 'new'),
    'oldest_new_at', (select min(created_at) from public.v_leads where stage = 'new'),
    'pay', public.pay_calc((select sales from mine)),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'count', n, 'sum', s) order by d)
      from (
        select (confirmed_at at time zone 'Asia/Tashkent')::date as d, count(*) as n, sum(total) as s
        from mo group by 1
      ) x
    ), '[]'::jsonb)
  )
$$;

-- Analytics (docs/loyiha.md 4.4): leads that came in [p_from, p_to] (local dates) and how far they got.
create or replace function public.analytics(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with c as (
    select * from public.v_leads
    where created_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and created_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or source_id = p_source)
      and (p_product is null or product_id = p_product)
  ),
  o as (
    select * from public.v_orders
    where confirmed_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and confirmed_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or source_id = p_source)
      and (p_product is null or product_id = p_product)
  )
  select jsonb_build_object(
    'funnel', jsonb_build_object(
      'leads', (select count(*) from c),
      'called', (select count(*) from c where first_call_at is not null),
      'contacted', (select count(*) from c where contacted_at is not null),
      'confirmed', (select count(*) from c where confirmed_at is not null),
      'confirmed_sum', (select coalesce(sum(order_total), 0) from c where confirmed_at is not null)
    ),
    'stages', coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*) as n from c group by stage) x), '{}'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('name', source_name, 'leads', n, 'contacted', ct, 'confirmed', cf, 'sum', s) order by n desc)
      from (select source_name, count(*) as n, count(contacted_at) as ct, count(confirmed_at) as cf, coalesce(sum(order_total), 0) as s
            from c group by source_name) x
    ), '[]'::jsonb),
    'by_product', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(product_name, 'Tanlanmagan'), 'leads', n, 'contacted', ct, 'confirmed', cf, 'sum', s) order by n desc)
      from (select product_name, count(*) as n, count(contacted_at) as ct, count(confirmed_at) as cf, coalesce(sum(order_total), 0) as s
            from c group by product_name) x
    ), '[]'::jsonb),
    'reasons', coalesce((
      select jsonb_agg(jsonb_build_object('reason', lost_reason, 'count', n) order by n desc)
      from (select lost_reason, count(*) as n from c where lost_reason is not null group by lost_reason) x
    ), '[]'::jsonb),
    'no_answer_now', (select count(*) from c where stage = 'no_answer'),
    'avg_first_call_min', (select round(avg(extract(epoch from first_call_at - created_at)) / 60) from c where first_call_at is not null),
    'avg_confirm_days', (select round((avg(extract(epoch from confirmed_at - created_at)) / 86400)::numeric, 1) from c where confirmed_at is not null),
    'orders_in_period', jsonb_build_object('count', (select count(*) from o), 'sum', (select coalesce(sum(total), 0) from o)),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'leads', coalesce(nl, 0), 'orders', coalesce(no, 0)) order by d)
      from (
        select d::date as d,
          (select count(*) from c where (c.created_at at time zone 'Asia/Tashkent')::date = d::date) as nl,
          (select count(*) from o where (o.confirmed_at at time zone 'Asia/Tashkent')::date = d::date) as no
        from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') d
      ) x
    ), '[]'::jsonb)
  )
$$;

revoke execute on function public.local_month_bounds(date), public.dashboard(date), public.analytics(date, date, uuid, uuid) from public, anon;
grant execute on function public.local_month_bounds(date), public.dashboard(date), public.analytics(date, date, uuid, uuid) to authenticated;
