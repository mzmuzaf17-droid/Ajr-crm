-- Delivery results are independent from the sales pipeline and the paid/order total.
-- Null means no delivery outcome has been recorded; do not guess for old orders.
alter table public.orders
  add column delivery_state text,
  add column delivery_version integer not null default 0,
  add constraint orders_delivery_state_check check (delivery_state is null or delivery_state in ('shipped','delivered','refused','returned'));

create function public.record_order_delivery(
  p_lead uuid, p_order uuid, p_expected integer, p_state text, p_note text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  o public.orders;
  memo text := nullif(btrim(coalesce(p_note, '')), '');
begin
  select * into o from public.orders where id = p_order and lead_id = l.id and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' then
    perform app_private.fail('ORDER_NOT_FOUND', 'Tasdiqlangan buyurtma topilmadi');
  end if;
  if p_expected is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Yetkazish holati yangilangan. Qayta oching.');
  end if;
  if not coalesce(
    case o.delivery_state
      when 'shipped' then p_state in ('delivered', 'refused', 'returned')
      when 'delivered' then p_state = 'returned'
      when 'refused' then p_state = 'returned'
      when 'returned' then false
      else p_state = 'shipped'
    end, false
  ) then
    perform app_private.fail('DELIVERY_TRANSITION', 'Bu yetkazish o‘zgarishiga ruxsat yo‘q');
  end if;
  if p_state in ('refused','returned') and memo is null then
    perform app_private.fail('DELIVERY_REASON', 'Sababini yozing');
  end if;
  if length(memo) > 300 then
    perform app_private.fail('DELIVERY_REASON', 'Izoh 300 belgidan oshmasin');
  end if;

  update public.orders set delivery_state = p_state, delivery_version = delivery_version + 1 where id = o.id;
  perform app_private.event(l.id, u.id, 'edited', null, null, memo,
    jsonb_build_object('order_delivery', p_state, 'order_id', o.id));
end
$$;
revoke execute on function public.record_order_delivery(uuid,uuid,integer,text,text) from public, anon;
grant execute on function public.record_order_delivery(uuid,uuid,integer,text,text) to authenticated;
