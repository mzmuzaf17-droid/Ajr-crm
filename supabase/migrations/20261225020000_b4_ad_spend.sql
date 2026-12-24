-- B4.1 (docs/loyiha.md 17): ad spend per source and day, and what a lead, a confirmed and a delivered
-- order really cost. Company money: only the admin writes and reads it.

create table public.ad_spend (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id),
  day date not null,
  amount bigint not null check (amount between 0 and 10000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id),
  unique (source_id, day)
);
create index ad_spend_day_idx on public.ad_spend (day);
alter table public.ad_spend enable row level security;
create policy ad_spend_read on public.ad_spend for select to authenticated
  using ((select public.current_app_role()) = 'admin');
revoke all on public.ad_spend from public, anon, authenticated;
grant select on public.ad_spend to authenticated;

-- Spend of one day (p_from = p_to), or of a period: split evenly, the first days take the odd so'm.
-- 0 is an answer too ("no ads that day"). Days already written are replaced only with p_replace.
-- Returns the number of days written.
create function public.save_ad_spend(p_source uuid, p_from date, p_to date, p_total bigint, p_replace boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_days int := p_to - p_from + 1;
  v_busy int;
begin
  if p_from is null or p_to is null or v_days not between 1 and 92 or p_from < date '2020-01-01' then
    perform app_private.fail('BAD_PERIOD', 'Davr noto‘g‘ri: 1 kundan 92 kungacha bo‘lsin');
  end if;
  if p_to > (now() at time zone 'Asia/Tashkent')::date then
    perform app_private.fail('BAD_DATE', 'Sana kelajakda bo‘lmasin');
  end if;
  if p_total is null or p_total not between 0 and 10000000000 then
    perform app_private.fail('BAD_AMOUNT', 'Summa 0 dan 10 000 000 000 so‘mgacha bo‘lsin');
  end if;
  perform 1 from public.sources where id = p_source;
  if not found then
    perform app_private.fail('BAD_SOURCE', 'Manba topilmadi');
  end if;
  -- One writer at a time, so two tabs cannot both see the days as free.
  perform pg_advisory_xact_lock(hashtext('ad_spend'));
  select count(*) into v_busy from public.ad_spend where source_id = p_source and day between p_from and p_to;
  if v_busy > 0 and not coalesce(p_replace, false) then
    perform app_private.fail('SPEND_EXISTS',
      format('Shu davrda %s kunga xarajat yozilgan. Almashtirsangiz, eskisi o‘chadi', v_busy));
  end if;
  insert into public.ad_spend (source_id, day, amount, updated_by)
  select p_source, p_from + i, p_total / v_days + case when i < p_total % v_days then 1 else 0 end, u.id
  from generate_series(0, v_days - 1) i
  on conflict (source_id, day) do update
    set amount = excluded.amount, updated_at = now(), updated_by = excluded.updated_by;
  return v_days;
end
$$;
revoke execute on function public.save_ad_spend(uuid, date, date, bigint, boolean) from public, anon;
grant execute on function public.save_ad_spend(uuid, date, date, bigint, boolean) to authenticated;

create function public.delete_ad_spend(p_source uuid, p_day date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  delete from public.ad_spend where source_id = p_source and day = p_day;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bu xarajat allaqachon o‘chirilgan');
  end if;
end
$$;
revoke execute on function public.delete_ad_spend(uuid, date) from public, anon;
grant execute on function public.delete_ad_spend(uuid, date) to authenticated;

-- One line of the report from its sums; a price is null when there is nothing to divide by.
create function app_private.ad_line(
  p_key uuid, p_name text, p_spend bigint, p_spend_days bigint, p_leads bigint, p_confirmed bigint,
  p_confirmed_sum bigint, p_delivered bigint, p_delivered_sum bigint, p_waiting bigint
) returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'key', p_key, 'name', p_name, 'spend', p_spend, 'spend_days', p_spend_days, 'leads', p_leads,
    'confirmed', p_confirmed, 'confirmed_sum', p_confirmed_sum,
    'delivered', p_delivered, 'delivered_sum', p_delivered_sum, 'waiting', p_waiting,
    'cost_lead', case when p_spend > 0 then round(p_spend::numeric / nullif(p_leads, 0)) end,
    'cost_confirmed', case when p_spend > 0 then round(p_spend::numeric / nullif(p_confirmed, 0)) end,
    'cost_delivered', case when p_spend > 0 then round(p_spend::numeric / nullif(p_delivered, 0)) end,
    'romi', case when p_spend > 0 then round(100.0 * (p_delivered_sum - p_spend) / p_spend) end)
$$;

-- Leads that came in [p_from, p_to] (Tashkent dates, without "Baza" call-backs) and what they became by today,
-- next to the spend of the same days. rows: one per source, biggest spend first; paid: only sources with spend
-- (a free source must not make the ads look cheaper); all: every source. waiting: confirmed, no result yet.
create function public.ad_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Tashkent';
  v_to timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Tashkent';
begin
  perform app_private.require_admin();
  with sp as (
    select source_id, sum(amount)::bigint as spend, count(*) as spend_days
    from public.ad_spend where day between p_from and p_to group by source_id
  ),
  ld as (
    select l.source_id, count(*) as leads,
      count(o.id) as confirmed, coalesce(sum(o.total), 0)::bigint as confirmed_sum,
      count(o.id) filter (where o.delivery_state = 'delivered') as delivered,
      coalesce(sum(o.total) filter (where o.delivery_state = 'delivered'), 0)::bigint as delivered_sum,
      count(o.id) filter (where o.delivery_state is null or o.delivery_state = 'with_courier') as waiting
    from public.leads l
    left join public.orders o on o.lead_id = l.id and o.status = 'confirmed'
    where l.created_at >= v_from and l.created_at < v_to and l.pipeline = 'lidlar'
    group by l.source_id
  ),
  s as (
    select src.id, src.name, coalesce(sp.spend, 0) as spend, coalesce(sp.spend_days, 0) as spend_days,
      coalesce(ld.leads, 0) as leads, coalesce(ld.confirmed, 0) as confirmed,
      coalesce(ld.confirmed_sum, 0) as confirmed_sum, coalesce(ld.delivered, 0) as delivered,
      coalesce(ld.delivered_sum, 0) as delivered_sum, coalesce(ld.waiting, 0) as waiting
    from public.sources src
    left join sp on sp.source_id = src.id
    left join ld on ld.source_id = src.id
    where sp.source_id is not null or ld.source_id is not null
  ),
  t as (
    select paid, coalesce(sum(spend), 0)::bigint as spend, coalesce(sum(leads), 0)::bigint as leads,
      coalesce(sum(confirmed), 0)::bigint as confirmed, coalesce(sum(confirmed_sum), 0)::bigint as confirmed_sum,
      coalesce(sum(delivered), 0)::bigint as delivered, coalesce(sum(delivered_sum), 0)::bigint as delivered_sum,
      coalesce(sum(waiting), 0)::bigint as waiting
    from (values (true), (false)) v (paid)
    left join s on s.spend > 0 or not v.paid
    group by paid
  )
  select jsonb_build_object(
    'days', p_to - p_from + 1,
    'rows', coalesce((
      select jsonb_agg(app_private.ad_line(id, name, spend, spend_days, leads, confirmed, confirmed_sum, delivered,
        delivered_sum, waiting) order by spend desc, leads desc, name) from s), '[]'::jsonb),
    'paid', (select app_private.ad_line(null, 'Reklama jami', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where paid),
    'all', (select app_private.ad_line(null, 'Hamma manbalar', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where not paid)
  ) into v_result;
  return v_result;
end
$$;
revoke execute on function public.ad_report(date, date) from public, anon;
grant execute on function public.ad_report(date, date) to authenticated;
revoke execute on function app_private.ad_line(uuid, text, bigint, bigint, bigint, bigint, bigint, bigint, bigint, bigint) from public, anon, authenticated;

-- Demo only: an older demo snapshot moves to today, now with its ad spend.
create or replace function app_private.demo_shift_time(p_delta interval) returns void
language plpgsql set search_path = '' as $$
declare
  c record;
  v_days int := floor(extract(epoch from p_delta) / 86400)::int;
begin
  for c in
    select table_schema, table_name, column_name
    from information_schema.columns
    where table_schema in ('public', 'app_private') and data_type = 'timestamp with time zone'
      and table_name in (select table_name from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'app_private'))
  loop
    execute format('update %I.%I set %I = %I + $1 where %I is not null', c.table_schema, c.table_name, c.column_name, c.column_name, c.column_name)
    using p_delta;
  end loop;
  -- Dates (delivery, course end) move by whole days.
  update public.orders set delivery_date = delivery_date + v_days where delivery_date is not null;
  update public.orders set course_end = course_end + v_days where course_end is not null;
  -- Through a far-away range: moving a day onto the next one would break unique (source_id, day).
  update public.ad_spend set day = day + 100000 + v_days;
  update public.ad_spend set day = day - 100000;
end
$$;
revoke execute on function app_private.demo_shift_time(interval) from public;
