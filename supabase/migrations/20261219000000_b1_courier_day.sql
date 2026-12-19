-- B1.2 (docs/loyiha.md 17): the courier's daily list.
-- One row per order handed to a courier (not canceled). The page filters by delivery_date + courier
-- and sums over the same filter. security_invoker: the caller's RLS applies (operator — own leads,
-- ROP — own room, admin — all).

create view public.v_courier_day with (security_invoker = true) as
select
  o.id as order_id,
  o.lead_id,
  o.courier_id,
  k.full_name as courier_name,
  k.phone as courier_phone,
  o.delivery_date,
  o.delivery_state,
  o.return_reason,
  o.handed_at,
  c.full_name,
  c.phone_e164 as phone,
  c.region,
  coalesce(nullif(btrim(o.address), ''), c.address) as address,
  o.note,
  coalesce((
    select string_agg(p.name || ' × ' || i.qty, ', ' order by p.sort, p.name)
    from public.order_items i join public.products p on p.id = i.product_id
    where i.order_id = o.id
  ), '') as items,
  (select coalesce(sum(i.qty), 0) from public.order_items i where i.order_id = o.id)::int as qty,
  o.total,
  u.full_name as owner_name
from public.orders o
join public.couriers k on k.id = o.courier_id
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
left join public.users u on u.id = l.owner_id
where o.status = 'confirmed'
  and o.courier_id is not null
  and o.delivery_state in ('with_courier', 'delivered', 'returned');

revoke all on public.v_courier_day from public, anon;
grant select on public.v_courier_day to authenticated;
