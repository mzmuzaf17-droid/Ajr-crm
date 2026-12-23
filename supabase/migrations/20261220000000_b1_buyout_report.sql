-- B1.3 (docs/loyiha.md 17): buyout (vykup) report.
-- One row per confirmed order with its delivery outcome. security_invoker: the caller's RLS applies
-- (operator — own leads, ROP — own room, admin — all).
-- handed = was given to a courier at least once; returned = handed, now "Qaytdi" or canceled after it;
-- in_transit = with the courier now. handed = delivered + returned + in_transit.

create view public.v_order_outcomes with (security_invoker = true) as
select
  o.id as order_id,
  o.lead_id,
  o.confirmed_at,
  o.total,
  o.created_by as operator_id,
  u.full_name as operator_name,
  l.product_id,
  p.name as product_name,
  l.source_id,
  s.name as source_name,
  nullif(btrim(c.region), '') as region,
  o.courier_id,
  k.full_name as courier_name,
  o.delivery_state,
  o.handed_at is not null as handed,
  o.delivery_state = 'delivered' as delivered,
  o.handed_at is not null and o.delivery_state in ('returned', 'canceled') as returned,
  o.delivery_state = 'with_courier' as in_transit
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
left join public.users u on u.id = o.created_by
left join public.products p on p.id = l.product_id
left join public.sources s on s.id = l.source_id
left join public.couriers k on k.id = o.courier_id
where o.status = 'confirmed';

revoke all on public.v_order_outcomes from public, anon;
grant select on public.v_order_outcomes to authenticated;

-- Orders confirmed in [p_from, p_to] (Tashkent dates), optional source/product filter.
-- Totals are over the whole filter; each breakdown is biggest confirmed sum first.
-- Operator pay is shown on both bases (pay itself stays on the confirmed sum, docs/loyiha.md 17).
create function public.buyout_report(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with o as (
    select * from public.v_order_outcomes
    where confirmed_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and confirmed_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or source_id = p_source)
      and (p_product is null or product_id = p_product)
  ),
  g as (
    select 'operator' as dim, operator_id::text as key, coalesce(operator_name, 'Noma’lum') as name, o.* from o
    union all
    select 'product', product_id::text, coalesce(product_name, 'Mahsulot tanlanmagan'), o.* from o
    union all
    select 'source', source_id::text, coalesce(source_name, 'Manba yo‘q'), o.* from o
    union all
    select 'region', region, coalesce(region, 'Viloyat yozilmagan'), o.* from o
    union all
    select 'courier', courier_id::text, courier_name, o.* from o where courier_id is not null
  ),
  a as (
    select dim, key, name,
      count(*)::int as orders,
      coalesce(sum(total), 0)::bigint as confirmed_sum,
      count(*) filter (where handed)::int as handed,
      count(*) filter (where delivered)::int as delivered,
      coalesce(sum(total) filter (where delivered), 0)::bigint as delivered_sum,
      count(*) filter (where returned)::int as returned,
      count(*) filter (where in_transit)::int as in_transit
    from g group by dim, key, name
  ),
  rows as (
    select dim, jsonb_agg(
      jsonb_build_object('key', key, 'name', name, 'orders', orders, 'confirmed_sum', confirmed_sum,
        'handed', handed, 'delivered', delivered, 'delivered_sum', delivered_sum,
        'returned', returned, 'in_transit', in_transit)
      || case when dim = 'operator' then jsonb_build_object(
           'pay_confirmed', (public.pay_calc(confirmed_sum) ->> 'total')::bigint,
           'pay_delivered', (public.pay_calc(delivered_sum) ->> 'total')::bigint)
         else '{}'::jsonb end
      order by confirmed_sum desc, handed desc, name) as list
    from a group by dim
  ),
  t as (
    select count(*)::int as orders,
      coalesce(sum(total), 0)::bigint as confirmed_sum,
      count(*) filter (where handed)::int as handed,
      count(*) filter (where delivered)::int as delivered,
      coalesce(sum(total) filter (where delivered), 0)::bigint as delivered_sum,
      count(*) filter (where returned)::int as returned,
      count(*) filter (where in_transit)::int as in_transit,
      count(*) filter (where not handed)::int as not_sent
    from o
  )
  select jsonb_build_object(
    'totals', jsonb_build_object('name', 'Jami', 'orders', t.orders, 'confirmed_sum', t.confirmed_sum,
      'handed', t.handed, 'delivered', t.delivered, 'delivered_sum', t.delivered_sum,
      'returned', t.returned, 'in_transit', t.in_transit, 'not_sent', t.not_sent),
    'by_operator', coalesce((select list from rows where dim = 'operator'), '[]'::jsonb),
    'by_product', coalesce((select list from rows where dim = 'product'), '[]'::jsonb),
    'by_source', coalesce((select list from rows where dim = 'source'), '[]'::jsonb),
    'by_region', coalesce((select list from rows where dim = 'region'), '[]'::jsonb),
    'by_courier', coalesce((select list from rows where dim = 'courier'), '[]'::jsonb)
  )
  from t
$$;

revoke execute on function public.buyout_report(date, date, uuid, uuid) from public, anon;
grant execute on function public.buyout_report(date, date, uuid, uuid) to authenticated;
