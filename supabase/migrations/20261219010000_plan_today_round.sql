-- U23 (docs/loyiha.md 15): "Bugun kerak" is rounded up to whole 1 000 so'm.
-- Was: ceil(left ÷ working days) to the so'm, so the room total read "2 200 001 so'm".
-- plan, sold and remaining stay exact. Same signature: existing grants are kept.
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
    where o.status = 'confirmed' and o.created_by = d.uid and o.confirmed_at >= b.starts and o.confirmed_at < b.ends
  ),
  w as (select public.workdays_left((select room_id from u), (select day from d)) as left_days)
  select jsonb_build_object(
    'plan', p.plan, 'sold', s.sold, 'sold_today', s.sold_today, 'orders', s.orders,
    'remaining', greatest(p.plan - s.sold, 0),
    'days_left', w.left_days,
    -- needed today = what was left this morning ÷ working days left (today included), up to whole 1 000 so'm
    'today_needed', (ceil(
      case when w.left_days > 0 then greatest(p.plan - (s.sold - s.sold_today), 0)::numeric / w.left_days
           else greatest(p.plan - s.sold, 0)::numeric end / 1000) * 1000)::bigint,
    'progress', case when p.plan > 0 then round(100.0 * s.sold / p.plan) else null end
  ) from p, s, w
$$;
