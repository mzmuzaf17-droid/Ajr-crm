-- B2.3 (docs/loyiha.md 17): anyone can be put into the "Baza" by hand, and the Baza table is the cheapest one.
-- The ROP is told when the client has not bought here before. Nothing is refused: a client from before the CRM has
-- no orders in it either.
-- security definer: the earlier order may be in a room this ROP does not see. Only yes or no comes back, and only for
-- an order the caller sees; null otherwise.
create function public.first_baza_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select l.pipeline = 'baza' and not exists (
    select 1 from public.leads e join public.orders b on b.lead_id = e.id
    where e.customer_id = l.customer_id and b.id <> o.id and b.status = 'confirmed' and b.approval = 'ok'
      and (b.delivery_state is null or b.delivery_state not in ('returned', 'canceled')))
  from public.orders o join public.leads l on l.id = o.lead_id
  where o.id = p_order and public.can_see_lead(l.id)
$$;
revoke execute on function public.first_baza_order(uuid) from public, anon;
grant execute on function public.first_baza_order(uuid) to authenticated;
