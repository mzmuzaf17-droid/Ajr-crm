-- MVP step 3 (docs/loyiha.md 17): one order list for every role; rows follow can_see_order.
-- Customer name, phone and address are hidden from the accountant.
-- shortcut: newest 500 orders, no paging; add filters and paging in step 9.
create or replace function public.order_list()
returns table (
  id uuid, status text, total bigint, course_days int, created_at timestamptz,
  operator_name text, room_name text, courier_name text,
  full_name text, phone text, region text, address text, items text
)
language sql stable security definer set search_path = '' as $$
  select o.id, o.status::text, o.total, o.course_days, o.confirmed_at,
    op.full_name, r.name, cu.full_name,
    case when s.show then c.full_name end,
    case when s.show then c.phone_e164 end,
    case when s.show then c.region end,
    case when s.show then coalesce(o.address, c.address) end,
    (select string_agg(p.name || ' × ' || i.qty, ', ' order by p.sort)
       from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id)
  from public.orders o
  join public.leads l on l.id = o.lead_id
  join public.customers c on c.id = l.customer_id
  left join public.users op on op.id = o.created_by
  left join public.rooms r on r.id = l.room_id
  left join public.users cu on cu.id = o.courier_id
  cross join (select coalesce(public.current_app_role()::text, '') <> 'accountant' as show) s
  where public.can_see_order(o.id) and o.status::text <> 'canceled'
  order by o.confirmed_at desc
  limit 500
$$;
revoke execute on function public.order_list() from public, anon;
grant execute on function public.order_list() to authenticated;
