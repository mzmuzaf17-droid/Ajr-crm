-- B2.2 (docs/loyiha.md 17): repeat purchases and customer lifetime value (LTV).
-- A purchase = a confirmed order that was delivered (money received). Returned, canceled and
-- not yet delivered orders do not count. security_invoker: the caller's RLS applies
-- (operator — own leads, ROP — own room, admin — all).

create index orders_delivered_idx on public.orders (delivered_at)
  where status = 'confirmed' and delivery_state = 'delivered';
-- All leads of a customer (LTV, earlier orders on the card). Only open leads had such an index.
create index leads_customer_idx on public.leads (customer_id);

-- One row per customer who bought at least once.
create view public.v_customer_value with (security_invoker = true) as
select
  l.customer_id,
  count(*)::int as deliveries,
  sum(o.total)::bigint as ltv,
  min(o.delivered_at) as first_delivered_at,
  max(o.delivered_at) as last_delivered_at
from public.orders o
join public.leads l on l.id = o.lead_id
where o.status = 'confirmed' and o.delivery_state = 'delivered'
group by l.customer_id;

revoke all on public.v_customer_value from public, anon;
grant select on public.v_customer_value to authenticated;

-- Purchases delivered in [p_from, p_to] (Tashkent dates), optional source/product filter.
-- A purchase is a repeat when the same customer has an earlier one (any date, any product).
-- repeat % = repeat_buyers / buyers; ltv_avg = what these buyers have paid in their whole life, per buyer.
-- A customer who bought in two groups (two products, two operators) is counted in each; totals count them once.
create function public.repeat_report(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  -- Buyers of the period first (index on delivered_at), then every purchase of those customers through the
  -- customer and lead indexes. The array keeps the plan linear: row-level security hides row counts from the planner.
  with life as materialized (
    select l.customer_id, l.product_id, l.source_id, o.created_by, o.total, o.delivered_at,
      row_number() over (partition by l.customer_id order by o.delivered_at, o.id) as n,
      sum(o.total) over (partition by l.customer_id) as ltv
    from public.leads l
    join public.orders o on o.lead_id = l.id
    where l.customer_id = any (array(
        select distinct pl.customer_id
        from public.orders po join public.leads pl on pl.id = po.lead_id
        where po.status = 'confirmed' and po.delivery_state = 'delivered'
          and po.delivered_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
          and po.delivered_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
          and (p_source is null or pl.source_id = p_source)
          and (p_product is null or pl.product_id = p_product)))
      and o.status = 'confirmed' and o.delivery_state = 'delivered'
  ),
  x as materialized (
    select life.*, (select nullif(btrim(c.region), '') from public.customers c where c.id = life.customer_id) as region
    from life
    where delivered_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and delivered_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or source_id = p_source)
      and (p_product is null or product_id = p_product)
  ),
  g as (
    select 'total' as dim, null::text as key, x.* from x
    union all select 'operator', created_by::text, x.* from x
    union all select 'product', product_id::text, x.* from x
    union all select 'source', source_id::text, x.* from x
    union all select 'region', region, x.* from x
  ),
  -- One row per customer in each group, so LTV is added once per customer.
  per_customer as (
    select dim, key, customer_id, max(ltv) as ltv, bool_or(n > 1) as is_repeat,
      count(*) as orders, count(*) filter (where n > 1) as repeat_orders,
      sum(total) as sum, coalesce(sum(total) filter (where n > 1), 0) as repeat_sum
    from g group by dim, key, customer_id
  ),
  a as (
    select dim, key,
      -- Names are looked up once per group, not per order.
      case dim
        when 'total' then 'Jami'
        when 'operator' then coalesce((select full_name from public.users where id::text = key), 'Noma’lum')
        when 'product' then coalesce((select name from public.products where id::text = key), 'Mahsulot tanlanmagan')
        when 'source' then coalesce((select name from public.sources where id::text = key), 'Manba yo‘q')
        else coalesce(key, 'Viloyat yozilmagan')
      end as name,
      count(*)::int as buyers,
      count(*) filter (where is_repeat)::int as repeat_buyers,
      sum(orders)::int as orders,
      sum(repeat_orders)::int as repeat_orders,
      sum(sum)::bigint as sum,
      sum(repeat_sum)::bigint as repeat_sum,
      round(avg(ltv))::bigint as ltv_avg
    from per_customer group by dim, key
  ),
  rows as (
    select dim, jsonb_agg(
      jsonb_build_object('key', key, 'name', name, 'buyers', buyers, 'repeat_buyers', repeat_buyers,
        'orders', orders, 'repeat_orders', repeat_orders, 'sum', sum, 'repeat_sum', repeat_sum, 'ltv_avg', ltv_avg)
      order by sum desc, buyers desc, name) as list
    from a group by dim
  )
  select jsonb_build_object(
    'totals', coalesce((select (list -> 0) - 'key' from rows where dim = 'total'),
      '{"name": "Jami", "buyers": 0, "repeat_buyers": 0, "orders": 0, "repeat_orders": 0, "sum": 0, "repeat_sum": 0, "ltv_avg": 0}'::jsonb),
    'by_operator', coalesce((select list from rows where dim = 'operator'), '[]'::jsonb),
    'by_product', coalesce((select list from rows where dim = 'product'), '[]'::jsonb),
    'by_source', coalesce((select list from rows where dim = 'source'), '[]'::jsonb),
    'by_region', coalesce((select list from rows where dim = 'region'), '[]'::jsonb)
  )
$$;

revoke execute on function public.repeat_report(date, date, uuid, uuid) from public, anon;
grant execute on function public.repeat_report(date, date, uuid, uuid) to authenticated;
