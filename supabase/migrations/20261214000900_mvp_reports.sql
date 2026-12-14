-- MVP step 10 (docs/loyiha.md 17): reports and pay.
-- Orders count from the moment the operator places them (any status but canceled): v_orders, dashboard,
-- plan_status, rating. Pay (rule 7) = 10 % of orders logistics marked "Muvaffaqiyatli", by the month they were closed.
-- salary_report: per operator per month (rooms, leads, orders, successes, pay) for admin, ROP (own room), accountant.
-- Copies: v_orders/dashboard/analytics from 20261201000300, plan_status from 20261204000100, rating from 20261206000000.

-- Rule 7 is 10 % only: the old per-40-million bonus is switched off (admin can set it again in Settings).
update public.settings set value = '0'::jsonb where key = 'bonus_amount';

create or replace view public.v_orders with (security_invoker = true) as
select
  o.id, o.lead_id, o.total, o.address, o.delivery_date, o.note, o.created_by, o.confirmed_at,
  l.source_id, l.product_id, c.full_name,
  (select coalesce(sum(qty), 0) from public.order_items i where i.order_id = o.id)::int as qty,
  o.status, o.closed_at
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
where o.status <> 'canceled';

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
  -- Pay (rule 7): only orders logistics marked "Muvaffaqiyatli", in the month they were closed.
  mine as (
    select coalesce(sum(o.total), 0)::bigint as sales from public.v_orders o, b
    where o.status::text = 'success' and o.closed_at >= b.starts and o.closed_at < b.ends
      and (public.current_app_role() = 'admin' or o.created_by = auth.uid())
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
      select jsonb_agg(jsonb_build_object('reason', reason, 'count', n) order by n desc)
      from (select coalesce(loss_reason_name, lost_reason::text) as reason, count(*) as n
            from c where lost_reason is not null group by 1) x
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

create or replace function public.plan_status(p_user uuid default null, p_day date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with d as (select coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date) as day, coalesce(p_user, auth.uid()) as uid),
  u as (select x.id, x.room_id from public.users x, d where x.id = d.uid),
  b as (select * from public.local_month_bounds((select day from d))),
  p as (select coalesce((select amount from public.plans, d where user_id = d.uid and month = date_trunc('month', d.day)::date), 0) as plan),
  s as (
    select coalesce(sum(o.total) filter (where true), 0)::bigint as sold,
      coalesce(sum(o.total) filter (where (o.confirmed_at at time zone 'Asia/Tashkent')::date = (select day from d)), 0)::bigint as sold_today,
      count(*)::int as orders
    from public.orders o, b, d
    where o.status <> 'canceled' and o.created_by = d.uid and o.confirmed_at >= b.starts and o.confirmed_at < b.ends
  ),
  w as (select public.workdays_left((select room_id from u), (select day from d)) as left_days)
  select jsonb_build_object(
    'plan', p.plan, 'sold', s.sold, 'sold_today', s.sold_today, 'orders', s.orders,
    'remaining', greatest(p.plan - s.sold, 0),
    'days_left', w.left_days,
    -- needed today = what was left this morning ÷ working days left (today included)
    'today_needed', case when w.left_days > 0 then ceil(greatest(p.plan - (s.sold - s.sold_today), 0)::numeric / w.left_days)::bigint else greatest(p.plan - s.sold, 0) end,
    'progress', case when p.plan > 0 then round(100.0 * s.sold / p.plan) else null end
  ) from p, s, w
$$;

create or replace function public.rating(p_period text default 'month', p_day date default null)
returns table (place int, user_id uuid, full_name text, orders int, total bigint, plan bigint, progress int, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  u public.users := app_private.require_user();
  d date := coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date);
  v_from timestamptz;
  v_to timestamptz;
begin
  if p_period = 'day' then
    v_from := d::timestamp at time zone 'Asia/Tashkent';
    v_to := (d + 1)::timestamp at time zone 'Asia/Tashkent';
  elsif p_period = 'month' then
    select b.starts, b.ends into v_from, v_to from public.local_month_bounds(d) b;
  else
    perform app_private.fail('BAD_PERIOD', 'Davrni tanlang: bugun yoki oy');
  end if;

  return query
  with ops as (
    select x.id, x.full_name from public.users x
    where x.role = 'operator' and x.is_active
      and (u.role = 'admin' or (u.room_id is not null and x.room_id = u.room_id))
  ),
  s as (
    select o.created_by as uid, count(*)::int as n, sum(o.total)::bigint as total
    from public.orders o
    where o.status <> 'canceled' and o.confirmed_at >= v_from and o.confirmed_at < v_to
      and o.created_by in (select id from ops)
    group by o.created_by
  ),
  r as (
    select ops.id, ops.full_name, coalesce(s.n, 0) as n, coalesce(s.total, 0)::bigint as total,
      case when p_period = 'month' then
        (select p.amount from public.plans p where p.user_id = ops.id and p.month = date_trunc('month', d)::date)
      end as plan
    from ops left join s on s.uid = ops.id
  )
  select (rank() over (order by r.n desc, r.total desc))::int, r.id, r.full_name, r.n, r.total,
    -- the plan amount follows plans RLS: own plan for an operator, all for ROP / admin; others see only the %
    case when u.role <> 'operator' or r.id = u.id then r.plan end,
    case when r.plan > 0 then round(100.0 * r.total / r.plan)::int end,
    r.id = u.id
  from r
  order by 1, r.full_name;
end
$$;


create or replace function public.salary_report(p_month date default null)
returns table (
  room_name text, user_id uuid, operator_name text,
  leads int, orders int, orders_sum bigint, success int, success_sum bigint, refused int, pay bigint
)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_from timestamptz;
  v_to timestamptz;
begin
  if u.role::text not in ('admin', 'rop', 'accountant') then
    perform app_private.fail('FORBIDDEN', 'Hisobot faqat admin, ROP va buxgalter uchun');
  end if;
  select b.starts, b.ends into v_from, v_to
  from public.local_month_bounds(coalesce(p_month, (now() at time zone 'Asia/Tashkent')::date)) b;

  return query
  with ops as (
    select x.id, x.full_name, x.room_id from public.users x
    where x.role = 'operator' and (u.role::text <> 'rop' or x.room_id = u.room_id)
  )
  select r.name, ops.id, ops.full_name,
    (select count(*)::int from public.leads l
      where l.owner_id = ops.id and l.created_at >= v_from and l.created_at < v_to),
    (select count(*)::int from public.orders o
      where o.created_by = ops.id and o.status <> 'canceled' and o.confirmed_at >= v_from and o.confirmed_at < v_to),
    (select coalesce(sum(o.total), 0)::bigint from public.orders o
      where o.created_by = ops.id and o.status <> 'canceled' and o.confirmed_at >= v_from and o.confirmed_at < v_to),
    s.n, s.total,
    (select count(*)::int from public.orders o
      where o.created_by = ops.id and o.status::text = 'refused' and o.closed_at >= v_from and o.closed_at < v_to),
    (public.pay_calc(s.total) ->> 'total')::bigint
  from ops
  left join public.rooms r on r.id = ops.room_id
  cross join lateral (
    select count(*)::int as n, coalesce(sum(o.total), 0)::bigint as total from public.orders o
    where o.created_by = ops.id and o.status::text = 'success' and o.closed_at >= v_from and o.closed_at < v_to
  ) s
  -- inactive operators only when they have something this month
  where exists (select 1 from public.users x where x.id = ops.id and x.is_active) or s.n > 0
  order by r.name nulls last, ops.full_name;
end $$;

revoke execute on function public.salary_report(date) from public, anon;
grant execute on function public.salary_report(date) to authenticated;
