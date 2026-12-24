-- U34 (docs/loyiha.md 15): the new home screen and the rating between rooms. Read-only functions, no data change.

-- The home screen and its chart read every order of a period, canceled ones too (orders_confirmed_idx holds only confirmed).
create index if not exists orders_placed_idx on public.orders (confirmed_at);
create index if not exists orders_author_idx on public.orders (created_by, confirmed_at);

-- All numbers of the home screen at one moment (Tashkent day, month and year).
--   placed    = every order written in the period, also one that was canceled later
--   confirmed = the ones that still stand: pay, plan and rating count these
--   expected  = open leads of the "Lidlar" board in "Most zakaz"; expected_today = their next call is today or already late
-- Scope: an operator has the orders they wrote (like the rating) and the leads they own; ROP: the leads of the room;
-- admin: everything. security definer: an order stays with its author after the lead went to a colleague.
create or replace function public.home_summary(p_now timestamptz default now()) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l_now timestamp := p_now at time zone 'Asia/Tashkent';
  l_day timestamp := date_trunc('day', l_now);
  l_month timestamp := date_trunc('month', l_now);
  l_year timestamp := date_trunc('year', l_now);
  -- the chart also looks at yesterday and at last month
  l_from timestamp := least(l_year, l_month - interval '1 month');
  result jsonb;
begin
  with o as materialized (
    select x.total, x.status, x.confirmed_at at time zone 'Asia/Tashkent' as at
    from public.orders x
    where x.confirmed_at >= l_from at time zone 'Asia/Tashkent' and x.confirmed_at <= p_now
      and (u.role = 'admin'
        or (u.role = 'operator' and x.created_by = u.id)
        or (u.role = 'rop' and exists (select 1 from public.leads l where l.id = x.lead_id and l.room_id = u.room_id)))
  ),
  by_day as (select at::date as day, sum(total)::bigint as total from o group by 1),
  td as materialized (select total, at from o where at >= l_day),
  mo as (
    select coalesce(sum(total), 0)::bigint as placed_sum, count(*)::int as placed_count,
      coalesce(sum(total) filter (where status = 'confirmed'), 0)::bigint as confirmed_sum,
      (count(*) filter (where status = 'confirmed'))::int as confirmed_count
    from o where at >= l_month
  ),
  my_leads as (
    select l.id, l.stage, l.created_at from public.leads l
    where l.pipeline = 'lidlar' and (l.stage = 'almost' or l.created_at >= l_month at time zone 'Asia/Tashkent')
      and (u.role = 'admin' or (u.role = 'operator' and l.owner_id = u.id) or (u.role = 'rop' and l.room_id = u.room_id))
  ),
  le as (
    select
      (count(*) filter (where created_at >= l_month at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads,
      (count(*) filter (where created_at >= l_day at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads_today,
      (count(*) filter (where stage = 'almost'))::int as expected,
      (count(*) filter (where stage = 'almost' and (
        select min(t.due_at) from public.tasks t
        where t.lead_id = my_leads.id and t.done_at is null and t.canceled_at is null
      ) < (l_day + interval '1 day') at time zone 'Asia/Tashkent'))::int as expected_today
    from my_leads
  ),
  -- today: how much was sold by every full hour, and by now
  hours as (
    select h * 60 as minute, l_day + make_interval(hours => h) as till
    from generate_series(
      least(9, extract(hour from l_now)::int, (select extract(hour from min(at))::int from td)),
      extract(hour from l_now)::int) h
    where h * 60 < extract(hour from l_now) * 60 + extract(minute from l_now)
    union all
    -- now: everything sold so far
    select (extract(hour from l_now) * 60 + extract(minute from l_now))::int, null
  ),
  days as (select d::date as day from generate_series(l_month, l_day, interval '1 day') d),
  months as (
    select m, coalesce((select sum(total) from by_day where day >= m and day < m + interval '1 month'), 0)::bigint as total
    from generate_series(l_year, l_month, interval '1 month') m
  )
  select jsonb_build_object(
    'today', to_char(l_day, 'YYYY-MM-DD'),
    'placed_sum', mo.placed_sum, 'placed_count', mo.placed_count,
    'confirmed_sum', mo.confirmed_sum, 'confirmed_count', mo.confirmed_count,
    'leads', le.leads, 'leads_today', le.leads_today,
    'expected', le.expected, 'expected_today', le.expected_today,
    -- pay is personal: only the operator's own
    'pay', case when u.role = 'operator' then public.pay_calc(mo.confirmed_sum) end,
    'day', jsonb_build_object(
      'total', (select coalesce(sum(total), 0)::bigint from td),
      -- yesterday by the same time
      'before', (select coalesce(sum(total), 0)::bigint from o
        where at >= l_day - interval '1 day' and at <= l_now - interval '1 day'),
      'points', (select jsonb_agg(jsonb_build_object('minute', h.minute, 'sum',
          (select coalesce(sum(total), 0)::bigint from td where h.till is null or at < h.till))
        order by h.minute) from hours h)),
    'month', jsonb_build_object(
      'total', mo.placed_sum,
      -- last month by the same day and time (a shorter month ends earlier)
      'before', (select coalesce(sum(total), 0)::bigint from o
        where at >= l_month - interval '1 month' and at < l_month
          and at <= l_month - interval '1 month' + (l_now - l_month)),
      'points', (select jsonb_agg(jsonb_build_object('day', extract(day from d.day)::int, 'sum',
          (select coalesce(sum(total), 0)::bigint from by_day b where b.day >= l_month and b.day <= d.day))
        order by d.day) from days d)),
    'year', jsonb_build_object(
      'total', (select sum(total)::bigint from months),
      'points', (select jsonb_agg(jsonb_build_object('month', extract(month from m)::int, 'sum', total) order by m) from months),
      -- growth: the first month with sales against the last finished one (the current month is not over)
      'first', (select jsonb_build_object('month', extract(month from m)::int, 'sum', total)
        from months where total > 0 and m < l_month order by m limit 1),
      'last', (select jsonb_build_object('month', extract(month from m)::int, 'sum', total)
        from months where m = l_month - interval '1 month'))
  ) into result
  from mo, le;
  return result;
end
$$;

-- Rooms against each other (Muzaffar, 2026-12-24), by the same rule as public.rating: confirmed orders of the active
-- operators, ties by sum. Everybody signed in sees only the room's name, its ROP, the totals and the plan %.
create or replace function public.rooms_rating(p_period text default 'month', p_day date default null)
returns table (place int, room_id uuid, room text, rop text, operators int, orders int, total bigint, progress int, is_mine boolean)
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
    select x.id, x.room_id as rid,
      case when p_period = 'month' then
        (select p.amount from public.plans p where p.user_id = x.id and p.month = date_trunc('month', d)::date)
      end as plan
    from public.users x where x.role = 'operator' and x.is_active and x.room_id is not null
  ),
  s as (
    select o.created_by as uid, count(*)::int as n, sum(o.total)::bigint as total
    from public.orders o
    where o.status = 'confirmed' and o.confirmed_at >= v_from and o.confirmed_at < v_to
      and o.created_by in (select id from ops)
    group by o.created_by
  ),
  r as (
    select ops.rid, count(*)::int as people, coalesce(sum(s.n), 0)::int as n,
      coalesce(sum(s.total), 0)::bigint as total, coalesce(sum(ops.plan), 0)::bigint as plan
    from ops left join s on s.uid = ops.id
    group by ops.rid
  )
  select (rank() over (order by r.n desc, r.total desc))::int, rm.id, rm.name,
    (select string_agg(x.full_name, ', ' order by x.full_name) from public.users x
      where x.room_id = rm.id and x.role = 'rop' and x.is_active),
    r.people, r.n, r.total,
    case when r.plan > 0 then round(100.0 * r.total / r.plan)::int end,
    coalesce(rm.id = u.room_id, false)
  from r join public.rooms rm on rm.id = r.rid
  where rm.is_active
  order by 1, rm.name;
end
$$;

revoke execute on function public.home_summary(timestamptz), public.rooms_rating(text, date) from public, anon;
grant execute on function public.home_summary(timestamptz), public.rooms_rating(text, date) to authenticated;
