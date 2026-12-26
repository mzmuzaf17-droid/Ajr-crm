-- U39 (docs/loyiha.md 15): the home screen in the new look, agreed with Muzaffar 2026-12-26.
-- home_summary() also gives every day and hour by itself, last month and yesterday beside them, and the small lines of
-- the cards. Only new keys: `points` (sums that grow) stay for the screen that is open while the new one is released.

create index if not exists lead_events_almost_idx on public.lead_events (created_at) where to_stage = 'almost';

create or replace function public.home_summary(p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u public.users := app_private.require_user();
  l_now timestamp := p_now at time zone 'Asia/Tashkent';
  l_day timestamp := date_trunc('day', l_now);
  l_month timestamp := date_trunc('month', l_now);
  l_year timestamp := date_trunc('year', l_now);
  -- the chart also looks at yesterday and at last month
  l_from timestamp := least(l_year, l_month - interval '1 month');
  -- the same day and time of last month (a shorter month ends earlier)
  l_then timestamp := least(l_month - interval '1 month' + (l_now - l_month), l_month - interval '1 microsecond');
  result jsonb;
begin
  with o as materialized (
    select x.total, x.status = 'confirmed' and x.approval = 'ok' as counted, x.confirmed_at at time zone 'Asia/Tashkent' as at,
      case
        when x.status <> 'confirmed' or x.delivery_state in ('returned', 'canceled') then 'lost'
        when x.delivery_state = 'delivered' then 'won'
        else 'way'
      end as went
    from public.orders x
    where x.confirmed_at >= l_from at time zone 'Asia/Tashkent' and x.confirmed_at <= p_now
      and (u.role = 'admin'
        or (u.role = 'operator' and x.created_by = u.id)
        or (u.role = 'rop' and exists (select 1 from public.leads l where l.id = x.lead_id and l.room_id = u.room_id)))
  ),
  by_day as (
    select at::date as day, sum(total)::bigint as total, count(*)::int as n,
      (count(*) filter (where went = 'won'))::int as won, (count(*) filter (where went = 'way'))::int as way,
      (count(*) filter (where went = 'lost'))::int as lost,
      (count(*) filter (where counted))::int as ok_n, coalesce(sum(total) filter (where counted), 0)::bigint as ok_total
    from o group by 1
  ),
  -- today and yesterday, by the hour
  by_hour as materialized (
    select at::date as day, extract(hour from at)::int as hour, sum(total)::bigint as total, count(*)::int as n
    from o where at >= l_day - interval '1 day' group by 1, 2
  ),
  span as (
    select least(9, extract(hour from l_now)::int, min(hour)) as h1,
      greatest(21, extract(hour from l_now)::int, max(hour)) as h2 from by_hour
  ),
  td as materialized (select total, at from o where at >= l_day),
  mo as (
    select coalesce(sum(total), 0)::bigint as placed_sum, count(*)::int as placed_count,
      coalesce(sum(total) filter (where counted), 0)::bigint as confirmed_sum,
      (count(*) filter (where counted))::int as confirmed_count,
      (count(*) filter (where at >= l_day))::int as placed_today
    from o where at >= l_month
  ),
  my_leads as (
    select l.id, l.stage, l.created_at from public.leads l
    where l.pipeline = 'lidlar' and (l.stage = 'almost' or l.created_at >= (l_month - interval '1 month') at time zone 'Asia/Tashkent')
      and (u.role = 'admin' or (u.role = 'operator' and l.owner_id = u.id) or (u.role = 'rop' and l.room_id = u.room_id))
  ),
  le as (
    select
      (count(*) filter (where created_at >= l_month at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads,
      (count(*) filter (where created_at >= l_day at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads_today,
      (count(*) filter (where created_at >= (l_month - interval '1 month') at time zone 'Asia/Tashkent'
        and created_at <= l_then at time zone 'Asia/Tashkent'))::int as leads_before,
      (count(*) filter (where stage = 'almost'))::int as expected,
      (count(*) filter (where stage = 'almost' and (
        select min(t.due_at) from public.tasks t
        where t.lead_id = my_leads.id and t.done_at is null and t.canceled_at is null
      ) < (l_day + interval '1 day') at time zone 'Asia/Tashkent'))::int as expected_today
    from my_leads
  ),
  came as (
    select (created_at at time zone 'Asia/Tashkent')::date as day, count(*)::int as n from my_leads
    where created_at >= l_month at time zone 'Asia/Tashkent' and created_at <= p_now group by 1
  ),
  -- clients who moved to "Most zakaz" that day
  near as (
    select (e.created_at at time zone 'Asia/Tashkent')::date as day, count(distinct e.lead_id)::int as n
    from public.lead_events e join public.leads l on l.id = e.lead_id
    where e.to_stage = 'almost' and e.from_stage is distinct from 'almost'
      and e.created_at >= l_month at time zone 'Asia/Tashkent' and e.created_at <= p_now and l.pipeline = 'lidlar'
      and (u.role = 'admin' or (u.role = 'operator' and l.owner_id = u.id) or (u.role = 'rop' and l.room_id = u.room_id))
    group by 1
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
    'placed_today', mo.placed_today,
    'placed_before', (select count(*)::int from o where at >= l_month - interval '1 month' and at <= l_then),
    'leads', le.leads, 'leads_today', le.leads_today, 'leads_before', le.leads_before,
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
        order by h.minute) from hours h),
      -- each hour by itself: today to now, yesterday to the end of the day
      'hours', (select jsonb_agg(jsonb_build_object('hour', h, 'sum', coalesce(b.total, 0), 'count', coalesce(b.n, 0)) order by h)
        from span cross join generate_series(span.h1, extract(hour from l_now)::int) h
        left join by_hour b on b.day = l_day::date and b.hour = h),
      'prev', (select jsonb_agg(jsonb_build_object('hour', h, 'sum', coalesce(b.total, 0)) order by h)
        from span cross join generate_series(span.h1, span.h2) h
        left join by_hour b on b.day = l_day::date - 1 and b.hour = h)),
    'month', jsonb_build_object(
      'total', mo.placed_sum,
      'before', (select coalesce(sum(total), 0)::bigint from o
        where at >= l_month - interval '1 month' and at <= l_then),
      'points', (select jsonb_agg(jsonb_build_object('day', extract(day from d.day)::int, 'sum',
          (select coalesce(sum(total), 0)::bigint from by_day b where b.day >= l_month and b.day <= d.day))
        order by d.day) from days d),
      -- each day by itself, and every day of last month
      'days', (select jsonb_agg(jsonb_build_object('day', extract(day from d.day)::int,
          'sum', coalesce(b.total, 0), 'count', coalesce(b.n, 0),
          'won', coalesce(b.won, 0), 'way', coalesce(b.way, 0), 'lost', coalesce(b.lost, 0),
          'ok_sum', coalesce(b.ok_total, 0), 'ok_count', coalesce(b.ok_n, 0),
          'leads', coalesce(c.n, 0), 'near', coalesce(n.n, 0)) order by d.day)
        from days d left join by_day b on b.day = d.day left join came c on c.day = d.day left join near n on n.day = d.day),
      'prev', (select jsonb_agg(jsonb_build_object('day', extract(day from d)::int, 'sum', coalesce(b.total, 0)) order by d)
        from generate_series(l_month - interval '1 month', l_month - interval '1 day', interval '1 day') d
        left join by_day b on b.day = d::date)),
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
$function$;

revoke execute on function public.home_summary(timestamptz) from public, anon;
grant execute on function public.home_summary(timestamptz) to authenticated;
