-- D8 (docs/loyiha.md 13): "Keyingi lid" is removed; rating of the room's operators.

drop function if exists public.next_lead(uuid);

-- Rating: the caller's room operators ranked by confirmed orders (today or this month), ties by sum.
-- Pay is never returned; a colleague's plan amount neither (only the %). Operator / ROP: own room only; admin: every active operator.
-- security definer: an operator cannot read colleagues' orders, only these totals.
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
    where o.status = 'confirmed' and o.confirmed_at >= v_from and o.confirmed_at < v_to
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

revoke execute on function public.rating(text, date) from public, anon;
grant execute on function public.rating(text, date) to authenticated;
