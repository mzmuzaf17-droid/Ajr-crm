-- B1.3, B1.4, B4.3 (docs/loyiha.md 17): a parcel that came back is not forgotten when the operator sends the order again.
-- update_order() empties handed_at, courier_id and returned_at so that the order starts its way anew. The buyout
-- report and the advice to take the money first looked at the same columns, so that Atkaz disappeared from them.

alter table public.orders
  add column came_back_at timestamptz,
  add column came_back_courier_id uuid references public.couriers (id);
comment on column public.orders.came_back_at is 'The last Atkaz before the operator sent the order again; null: never sent again';

-- Orders sent again before this release, from their history. Only the two new columns are written.
update public.orders o set came_back_at = e.at, came_back_courier_id = e.courier
from (
  select r.order_id, r.at, (
      select case when count(*) = 1 then (array_agg(k.id))[1] end
      from public.couriers k
      where k.full_name = (
        select g.data ->> 'courier' from public.lead_events g
        where g.lead_id = r.lead_id and g.kind = 'delivery' and g.data ->> 'delivery' = 'with_courier'
          and g.data ->> 'order_id' = r.order_id::text and g.created_at <= r.at
        order by g.created_at desc, g.id desc limit 1)
    ) as courier
  from (
    select x.id as order_id, x.lead_id, max(b.created_at) as at
    from public.orders x join public.lead_events b on b.lead_id = x.lead_id and b.kind = 'delivery'
      and b.data ->> 'delivery' = 'returned' and b.data ->> 'order_id' = x.id::text
    where x.returned_at is null
    group by x.id, x.lead_id
  ) r
) e
where o.id = e.order_id;

/* As in 20261228000000_b23_price_formats.sql, plus came_back_at and came_back_courier_id. */
create or replace function public.update_order(p_order uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid;
  l public.leads;
  o public.orders;
  v_total bigint;
  v_address text := nullif(trim(coalesce(p ->> 'address', '')), '');
  v_before jsonb;
  v_after jsonb;
  v_changed boolean;
  v_approval text;
begin
  select lead_id into v_lead from public.orders where id = p_order;
  if v_lead is null or not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  -- Lock order: customer, lead, order (same as change_stage).
  perform 1 from public.customers where id = (select customer_id from public.leads where id = v_lead) for update;
  l := app_private.lead_for_change(v_lead);
  select * into o from public.orders where id = p_order and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  if (p ->> 'expected_version')::int is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Zakaz boshqa oynada o‘zgargan. Kartani yangilang.');
  end if;
  if not coalesce(o.delivery_state = 'returned', o.approval in ('waiting', 'rejected')) then
    perform app_private.fail('ORDER_LOCKED', 'ROP tasdiqlagan zakazni o‘zgartirib bo‘lmaydi. ROPga ayting: u qaytarsa, tuzatasiz');
  end if;

  v_total := app_private.order_total(p);
  select jsonb_object_agg(product_id, qty) into v_before from public.order_items where order_id = o.id;
  delete from public.order_items where order_id = o.id;
  perform app_private.write_order_items(o.id, p -> 'items');
  select jsonb_object_agg(product_id, qty) into v_after from public.order_items where order_id = o.id;
  perform app_private.keep_order_address(l.customer_id, v_address);

  v_changed := v_total is distinct from o.total or v_address is distinct from nullif(trim(coalesce(o.address, '')), '')
    or v_after is distinct from v_before;
  v_approval := case when o.approval = 'ok' and not v_changed then 'ok' else 'waiting' end;
  update public.orders set total = v_total, address = v_address,
    delivery_date = nullif(p ->> 'delivery_date', '')::date,
    note = nullif(trim(coalesce(p ->> 'note', '')), ''),
    approval = v_approval,
    approved_at = case when v_approval = 'ok' then approved_at end,
    approved_by = case when v_approval = 'ok' then approved_by end,
    approval_reason = null, approval_note = null,
    -- After an Atkaz it is a parcel to send again; the reports still know that it came back.
    came_back_at = coalesce(returned_at, came_back_at), came_back_courier_id = coalesce(courier_id, came_back_courier_id),
    delivery_state = null, courier_id = null, handed_at = null, returned_at = null, return_reason = null,
    delivery_version = delivery_version + 1
  where id = o.id;
  -- The table's sum is worked out again only for other goods or another table, and never past the ROP's answer.
  if v_approval = 'waiting' and (v_after is distinct from v_before
      or coalesce(nullif(p ->> 'price_format', ''), o.price_format) is distinct from o.price_format or o.price_format is null) then
    perform app_private.keep_order_price(o.id, coalesce(nullif(p ->> 'price_format', ''), o.price_format), l.pipeline);
  end if;

  -- What this order was given back for is done.
  update public.tasks set done_at = now(), done_by = u.id
  where lead_id = l.id and kind = 'other' and done_at is null and canceled_at is null
    and (title like 'ROP zakazni qaytardi:%' or title like 'Qayta aloqa: buyurtma qaytdi%');
  update public.leads set updated_at = now() where id = l.id;
  perform app_private.event(l.id, u.id, 'delivery', null, null, null, jsonb_strip_nulls(jsonb_build_object(
    'delivery', case when v_approval = 'ok' then 'resent' else 'sent' end, 'order_id', o.id, 'from', o.delivery_state,
    'total', v_total, 'total_before', case when v_total <> o.total then o.total end)));
  return jsonb_build_object('approval', v_approval, 'version', o.delivery_version + 1);
end
$$;

/* As in 20261227000100_order_path.sql, plus: a cancelled order leaves no "ROP zakazni qaytardi" task. */
create or replace function public.set_order_delivery(p_order uuid, p_state text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_staff();
  v_lead uuid;
  l public.leads;
  o public.orders;
  c public.couriers;
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_reason text := nullif(p ->> 'reason', '');
  v_day date;
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_end date;
  v_who uuid;
  v_taken bigint := nullif(p ->> 'taken_total', '')::bigint;
  v_ordered int;
  v_got int;
begin
  -- Lock order: lead, then order (same as change_stage).
  select lead_id into v_lead from public.orders where id = p_order;
  if v_lead is null or not (u.role = 'logistics' or public.can_see_lead(v_lead)) then
    perform app_private.fail('NOT_FOUND', 'Buyurtma topilmadi');
  end if;
  select * into l from public.leads where id = v_lead for update;
  select * into o from public.orders where id = p_order and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' or (u.role = 'logistics' and o.approval <> 'ok') then
    perform app_private.fail('NOT_FOUND', 'Tasdiqlangan buyurtma topilmadi');
  end if;
  if p_state = 'canceled' then
    if (u.role = 'admin' or (u.role = 'rop' and u.room_id = l.room_id)) is not true then
      perform app_private.fail('FORBIDDEN', 'Zakazni ROP yoki admin bekor qiladi');
    end if;
  elsif p_state = 'undo' then
    if u.role <> 'admin' then
      perform app_private.fail('FORBIDDEN', 'Uspeshkani faqat admin qaytaradi');
    end if;
  elsif u.role not in ('logistics', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Bu bosqichni logistika belgilaydi');
  end if;
  if (p ->> 'expected_version')::int is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Yetkazish holati boshqa oynada o‘zgargan. Kartani yangilang.');
  end if;
  if not coalesce(case o.delivery_state
      when 'with_courier' then p_state in ('delivered', 'returned')
      when 'returned' then p_state in ('with_courier', 'canceled')
      when 'delivered' then p_state = 'undo'
      when 'canceled' then false
      else p_state in ('with_courier', 'canceled')
    end, false) then
    perform app_private.fail('DELIVERY_TRANSITION', 'Bu holatga o‘tib bo‘lmaydi');
  end if;
  if p_state <> 'canceled' and o.approval <> 'ok' then
    perform app_private.fail('NOT_APPROVED', 'Avval ROP tasdiqlaydi');
  end if;
  if length(v_note) > 300 then
    perform app_private.fail('NOTE_LONG', 'Izoh 300 belgidan oshmasin');
  end if;

  case p_state
    when 'with_courier' then
      select * into c from public.couriers where id = nullif(p ->> 'courier_id', '')::uuid and is_active;
      if not found then
        perform app_private.fail('COURIER_REQUIRED', 'Kuryerni tanlang');
      end if;
      v_day := nullif(p ->> 'delivery_date', '')::date;
      if v_day is null then
        perform app_private.fail('DATE_REQUIRED', 'Yetkazish sanasini tanlang');
      end if;
      if v_day < v_today then
        perform app_private.fail('DATE_PAST', 'Sana o‘tib ketgan. Bugun yoki keyingi kunni tanlang');
      end if;
      update public.orders set delivery_state = p_state, courier_id = c.id, delivery_date = v_day,
        handed_at = now(), return_reason = null, delivery_version = delivery_version + 1
      where id = o.id;
    when 'delivered' then
      -- Without "items" the customer took everything; a part of it is Uspeshka too.
      if jsonb_typeof(p -> 'items') = 'array' then
        if exists (
          select 1 from jsonb_array_elements(p -> 'items') x
          left join public.order_items i on i.order_id = o.id and i.product_id = (x ->> 'product_id')::uuid
          where i.product_id is null or coalesce((x ->> 'qty')::int, -1) not between 0 and i.qty
        ) then
          perform app_private.fail('TAKEN_QTY', 'Olingan dona zakazdagidan ko‘p bo‘lmasin');
        end if;
        update public.order_items i set taken_qty = (x ->> 'qty')::int
        from jsonb_array_elements(p -> 'items') x
        where i.order_id = o.id and i.product_id = (x ->> 'product_id')::uuid;
      end if;
      update public.order_items set taken_qty = qty where order_id = o.id and taken_qty is null;
      select coalesce(sum(qty), 0), coalesce(sum(taken_qty), 0) into v_ordered, v_got
      from public.order_items where order_id = o.id;
      if v_ordered > 0 and v_got = 0 then
        perform app_private.fail('TAKEN_NONE', 'Hech narsa olmagan bo‘lsa, Atkazni bosing');
      end if;
      if v_taken is null and v_got < v_ordered then
        perform app_private.fail('TAKEN_TOTAL', 'Olingan pulni yozing');
      end if;
      v_taken := coalesce(v_taken, o.total);
      if v_taken <= 0 or v_taken > o.total then
        perform app_private.fail('TAKEN_TOTAL', 'Olingan pul zakaz summasidan ko‘p bo‘lmasin');
      end if;
      -- B2.1: the course end is fixed at delivery (a later product change does not move it).
      v_end := app_private.course_end(o.id, v_today);
      update public.orders set delivery_state = p_state, delivered_at = now(), course_end = v_end,
        taken_total = v_taken, delivery_version = delivery_version + 1
      where id = o.id;
      v_who := app_private.order_task_owner(l, u.id);
      insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by) values
        (l.id, 'other', 'Natija qo‘ng‘irog‘i: foyda bormi, shikoyat bormi',
          app_private.at_ten(v_today + 3), v_who, u.id),
        (l.id, 'other', 'Qayta sotuv: kurs ' || to_char(v_end, 'DD.MM.YYYY') || ' da tugaydi',
          app_private.at_ten(greatest(v_end - 5, v_today + 4)), v_who, u.id);
    when 'returned' then
      if app_private.return_reason_label(v_reason) is null then
        perform app_private.fail('REASON_REQUIRED', 'Qaytish sababini tanlang');
      end if;
      if v_reason = 'other' and v_note is null then
        perform app_private.fail('NOTE_REQUIRED', '"Boshqa" sabab uchun izoh yozing');
      end if;
      update public.orders set delivery_state = p_state, returned_at = now(), return_reason = v_reason,
        delivery_version = delivery_version + 1
      where id = o.id;
      -- The operator calls the customer back: why, and can we send again?
      insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
      values (l.id, 'other', 'Qayta aloqa: buyurtma qaytdi (' || app_private.return_reason_label(v_reason) || ')',
        now(), app_private.order_task_owner(l, u.id), u.id);
    when 'undo' then
      -- Uspeshka pressed by mistake: the parcel is with the courier again, the calls it planned are off.
      if v_note is null then
        perform app_private.fail('NOTE_REQUIRED', 'Nega qaytarayotganingizni yozing');
      end if;
      update public.tasks set canceled_at = now()
      where lead_id = l.id and kind = 'other' and created_at = o.delivered_at and done_at is null and canceled_at is null
        and (title like 'Natija qo‘ng‘irog‘i:%' or title like 'Qayta sotuv: kurs %');
      update public.order_items set taken_qty = null where order_id = o.id;
      update public.orders set delivery_state = 'with_courier', delivered_at = null, course_end = null, taken_total = null,
        delivery_version = delivery_version + 1
      where id = o.id;
    when 'canceled' then
      update public.orders set delivery_state = p_state, delivery_version = delivery_version + 1 where id = o.id;
      -- Nothing to correct any more. The call after an Atkaz stays: the customer is still to be called.
      update public.tasks set canceled_at = now()
      where lead_id = l.id and kind = 'other' and done_at is null and canceled_at is null
        and title like 'ROP zakazni qaytardi:%';
  end case;

  update public.leads set updated_at = now() where id = l.id;
  perform app_private.event(l.id, u.id, 'delivery', null, null, v_note, jsonb_strip_nulls(jsonb_build_object(
    'delivery', p_state, 'order_id', o.id, 'from', o.delivery_state,
    'courier', c.full_name, 'delivery_date', v_day,
    'reason', case when p_state = 'returned' then v_reason end,
    'total', case when p_state = 'delivered' then o.total end,
    'taken_total', case when p_state = 'delivered' then v_taken end,
    'taken_qty', case when v_got < v_ordered then v_got end, 'qty', case when v_got < v_ordered then v_ordered end,
    'course_end', v_end)));
  return jsonb_build_object('state', case when p_state = 'undo' then 'with_courier' else p_state end,
    'version', o.delivery_version + 1);
end
$$;

/* "Kuryerga berildi" = at least once; berildi = yetkazildi + qaytdi + yo'lda holds for every order. */
create or replace view public.v_order_outcomes with (security_invoker = true) as
 SELECT o.id AS order_id,
    o.lead_id,
    o.confirmed_at,
    -- Corrected after an Atkaz and not confirmed again yet: the trip counts, the sum does not (as in the pay).
    CASE WHEN o.approval = 'ok' THEN o.total ELSE 0::bigint END AS total,
    o.created_by AS operator_id,
    u.full_name AS operator_name,
    l.product_id,
    p.name AS product_name,
    l.source_id,
    s.name AS source_name,
    NULLIF(btrim(c.region), ''::text) AS region,
    COALESCE(o.courier_id, o.came_back_courier_id) AS courier_id,
    k.full_name AS courier_name,
    o.delivery_state,
    (o.handed_at IS NOT NULL OR o.came_back_at IS NOT NULL) AS handed,
    (o.delivery_state = 'delivered'::text) AS delivered,
    -- Sent again but not with a courier yet: it is still the parcel that came back.
    CASE
        WHEN o.delivery_state IS NULL THEN o.came_back_at IS NOT NULL
        ELSE o.delivery_state IN ('returned', 'canceled') AND (o.handed_at IS NOT NULL OR o.came_back_at IS NOT NULL)
    END AS returned,
    (o.delivery_state = 'with_courier'::text) AS in_transit,
    COALESCE(o.taken_total, o.total) AS received
   FROM ((((((public.orders o
     JOIN public.leads l ON ((l.id = o.lead_id)))
     JOIN public.customers c ON ((c.id = l.customer_id)))
     LEFT JOIN public.users u ON ((u.id = o.created_by)))
     LEFT JOIN public.products p ON ((p.id = l.product_id)))
     LEFT JOIN public.sources s ON ((s.id = l.source_id)))
     LEFT JOIN public.couriers k ON ((k.id = COALESCE(o.courier_id, o.came_back_courier_id))))
  WHERE (o.status = 'confirmed'::public.order_status) AND (o.approval = 'ok' OR o.came_back_at IS NOT NULL);

/* The same meaning of "came back" as in the report. */
create or replace function public.prepay_advice(p_lead uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select nullif(count(*), 0)::int
  from public.leads me
  join public.leads l on l.customer_id = me.customer_id
  join public.orders o on o.lead_id = l.id
  where me.id = p_lead and public.can_see_lead(me.id) and o.status = 'confirmed'
    and case when o.delivery_state is null then o.came_back_at is not null
      else o.delivery_state in ('returned', 'canceled') and (o.handed_at is not null or o.came_back_at is not null) end
  having count(*) >= 3
$$;
