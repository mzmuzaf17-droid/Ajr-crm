-- B4.3 (docs/loyiha.md 17), Muzaffar 2026-12-25: after 3 returned orders the operator is advised to take the money first.
-- Counts all orders of the client, whoever sold them; "returned" as in the buyout report: went to a courier and
-- now stands "Qaytdi" or was canceled after it. Null below 3. It only advises, the order is never blocked.
create function public.prepay_advice(p_lead uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select nullif(count(*), 0)::int
  from public.leads me
  join public.leads l on l.customer_id = me.customer_id
  join public.orders o on o.lead_id = l.id
  where me.id = p_lead and public.can_see_lead(me.id)
    and o.status = 'confirmed' and o.handed_at is not null and o.delivery_state in ('returned', 'canceled')
  having count(*) >= 3
$$;
revoke execute on function public.prepay_advice(uuid) from public, anon;
grant execute on function public.prepay_advice(uuid) to authenticated;
