-- S21 (D-38; AC-130..AC-133): monthly plan per operator, room rating, attendance.

-- Working days of the month of p_today (Monday to Saturday): all, before p_today, from p_today on.
create or replace function public.plan_days(p_today date)
returns table (total int, passed int, remaining int)
language sql immutable set search_path = '' as $$
  with d as (
    select g::date as day
    from generate_series(date_trunc('month', p_today)::date, (date_trunc('month', p_today) + interval '1 month - 1 day')::date, interval '1 day') g
    where extract(isodow from g) <= 6
  )
  select count(*)::int, count(*) filter (where day < p_today)::int, count(*) filter (where day >= p_today)::int from d
$$;
revoke execute on function public.plan_days(date) from public;
grant execute on function public.plan_days(date) to authenticated;

create table public.operator_plans (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  orders_target int not null check (orders_target >= 0),
  sum_target bigint not null check (sum_target >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, month)
);
create trigger operator_plans_touch before update on public.operator_plans for each row execute function public.touch_updated_at();
alter table public.operator_plans enable row level security;
create policy operator_plans_read on public.operator_plans for select to authenticated using (
  profile_id = (select auth.uid())
  or public.current_app_role() in ('admin', 'director')
  or (public.current_app_role() = 'manager'
      and exists (select 1 from public.profiles p where p.id = profile_id and p.room_id = public.current_room_id()))
);
grant select on public.operator_plans to authenticated;

create or replace function public.admin_set_plan(p_profile uuid, p_month date, p_orders int, p_sum bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Tashkent')::date))::date;
begin
  perform app_private.require_role('admin');
  if not exists (select 1 from public.profiles where id = p_profile and role = 'operator') then
    perform app_private.fail('NOT_FOUND', 'Operator topilmadi');
  end if;
  if coalesce(p_orders, -1) < 0 or coalesce(p_sum, -1) < 0 then
    perform app_private.fail('INVALID', 'Reja manfiy bo''lishi mumkin emas');
  end if;
  insert into public.operator_plans (profile_id, month, orders_target, sum_target) values (p_profile, v_month, p_orders, p_sum)
  on conflict (profile_id, month) do update set orders_target = excluded.orders_target, sum_target = excluded.sum_target;
  perform app_private.audit('settings_changed', 'operator_plans', p_profile,
    jsonb_build_object('month', v_month, 'orders', p_orders, 'sum', p_sum));
end
$$;

-- AC-131: this month's plan against confirmed orders (the same numbers as v_operator_stats).
create view public.v_plan_progress with (security_invoker = true) as
select s.operator_id, s.full_name, s.room_id,
       pl.orders_target, pl.sum_target,
       s.orders_month as orders_done, s.sum_month as sum_done,
       d.total as total_days, d.passed as passed_days, d.remaining as remaining_days,
       case when d.remaining > 0 then ceil(greatest(0, pl.orders_target - s.orders_month)::numeric / d.remaining)::int else 0 end as need_today,
       case when d.remaining > 0 then ceil(greatest(0, pl.sum_target - s.sum_month)::numeric / d.remaining)::bigint else 0 end as need_today_sum,
       (d.passed > 0 and s.orders_month::numeric < pl.orders_target::numeric * d.passed / d.total) as pace_low
from public.v_operator_stats s
join public.operator_plans pl
  on pl.profile_id = s.operator_id and pl.month = date_trunc('month', now() at time zone 'Asia/Tashkent')::date
cross join lateral public.plan_days((now() at time zone 'Asia/Tashkent')::date) d;

-- AC-132: room rating by confirmed money this month, then count. Totals only (no leads), so an
-- operator may see colleagues; operator and manager get their own room, admin/director pass one.
create or replace function public.room_rating(p_room uuid)
returns table (rank int, profile_id uuid, full_name text, orders_month int, sum_month bigint, is_me boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('operator', 'manager', 'director', 'admin');
  v_room uuid := case when r in ('admin', 'director') then p_room else public.current_room_id() end;
begin
  return query
  with t as (
    select p.id, p.full_name,
           count(l.id) filter (where l.order_review = 'confirmed' and date_trunc('month', l.reviewed_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent'))::int as o,
           coalesce(sum(l.order_total) filter (where l.order_review = 'confirmed' and date_trunc('month', l.reviewed_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')), 0)::bigint as s
    from public.profiles p left join public.leads l on l.assigned_to = p.id
    where p.role = 'operator' and p.is_active and p.room_id = v_room
    group by p.id, p.full_name
  )
  select (rank() over (order by t.s desc, t.o desc))::int, t.id, t.full_name, t.o, t.s, t.id = auth.uid()
  from t order by 1, t.full_name;
end
$$;

-- AC-133: arrival = first start of the day; late after shift start + 10 minutes.
create view public.v_attendance with (security_invoker = true) as
with first as (
  select w.profile_id, (w.started_at at time zone 'Asia/Tashkent')::date as day, min(w.started_at) as arrived_at
  from public.work_sessions w
  group by 1, 2
)
select f.profile_id, p.full_name, p.room_id, p.shift, f.day, f.arrived_at,
       st.start as shift_start,
       greatest(0, floor(extract(epoch from (f.arrived_at at time zone 'Asia/Tashkent')::time - st.start) / 60))::int as late_minutes,
       ((f.arrived_at at time zone 'Asia/Tashkent')::time > st.start + interval '10 minutes') as is_late
from first f
join public.profiles p on p.id = f.profile_id and p.role = 'operator'
cross join lateral (
  select coalesce(((select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'start')::time, '09:00') as start
) st;

grant select on public.v_plan_progress, public.v_attendance to authenticated;

-- "Ishdaman" on a new day closes a session left open from an earlier day (at that day's shift end)
-- and opens today's, so every day has its own arrival time.
create or replace function public.set_work_status(p_status public.work_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_end time;
begin
  perform app_private.require_role('operator', 'manager', 'admin');
  update public.profiles set work_status = p_status where id = auth.uid();
  select coalesce(((select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'end')::time, '21:00')
    into v_end from public.profiles p where p.id = auth.uid();
  update public.work_sessions
  set ended_at = least(now(), (((started_at at time zone 'Asia/Tashkent')::date + v_end) at time zone 'Asia/Tashkent'))
  where profile_id = auth.uid() and ended_at is null
    and (started_at at time zone 'Asia/Tashkent')::date < (now() at time zone 'Asia/Tashkent')::date;
  if p_status = 'working' then
    if not exists (select 1 from public.work_sessions where profile_id = auth.uid() and ended_at is null) then
      insert into public.work_sessions (profile_id) values (auth.uid());
    end if;
  else
    update public.work_sessions set ended_at = now() where profile_id = auth.uid() and ended_at is null;
  end if;
end
$$;

do $$
declare
  f text;
begin
  foreach f in array array['public.admin_set_plan(uuid, date, int, bigint)', 'public.room_rating(uuid)'] loop
    execute format('revoke execute on function %s from public', f);
    execute format('grant execute on function %s to authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then
      execute format('revoke execute on function %s from anon', f);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.plan_days(date) from anon';
  end if;
end
$$;
