-- B2.1 (docs/loyiha.md 17): product course length and follow-up calls after delivery.
-- Admin sets "1 dona necha kun" per product (default 30). When an order is delivered:
-- course end = delivery day + the longest line (qty × days), saved on the order;
-- tasks for the lead owner: "Natija qo'ng'irog'i" in 3 days, "Qayta sotuv" 5 days before the course ends
-- (not earlier than the day after the result call). Both at 10:00 Tashkent.

alter table public.products
  add column course_days integer not null default 30 check (course_days between 1 and 365);

alter table public.orders add column course_end date;

-- Course end of an order delivered on p_day: the longest line wins (a customer takes products side by side).
create function app_private.course_end(p_order uuid, p_day date) returns date
language sql stable set search_path = '' as $$
  select p_day + coalesce(max(i.qty * p.course_days), 30)
  from public.order_items i join public.products p on p.id = i.product_id
  where i.order_id = p_order
$$;

-- 10:00 Tashkent on a day, as a timestamp.
create function app_private.at_ten(p_day date) returns timestamptz
language sql immutable set search_path = '' as $$
  select (p_day + time '10:00') at time zone 'Asia/Tashkent'
$$;

-- p: {id?, name, price, is_active, sort, course_days?}
create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
  v_days int := nullif(p ->> 'course_days', '')::int;
begin
  if v_days is not null and (v_days < 1 or v_days > 365) then
    perform app_private.fail('COURSE_DAYS', '1 dona necha kunga yetishini yozing (1–365)');
  end if;
  if v is null then
    insert into public.products (name, price, is_active, sort, course_days)
    values (trim(p ->> 'name'), coalesce((p ->> 'price')::bigint, 0), coalesce((p ->> 'is_active')::boolean, true),
      coalesce((p ->> 'sort')::int, 0), coalesce(v_days, 30))
    returning id into v;
  else
    update public.products set name = trim(p ->> 'name'), price = coalesce((p ->> 'price')::bigint, price),
      is_active = coalesce((p ->> 'is_active')::boolean, is_active), sort = coalesce((p ->> 'sort')::int, sort),
      course_days = coalesce(v_days, course_days)
    where id = v;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('NAME_TAKEN', 'Bunday mahsulot bor');
  return null;
end
$$;

-- p: {expected_version, courier_id?, delivery_date?, reason?, note?}. Returns {state, version}.
create or replace function public.set_order_delivery(p_order uuid, p_state text, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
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
begin
  -- Lock order: lead, then order (same as change_stage).
  select lead_id into v_lead from public.orders where id = p_order;
  if v_lead is null or not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Buyurtma topilmadi');
  end if;
  l := app_private.lead_for_change(v_lead);
  select * into o from public.orders where id = p_order and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' then
    perform app_private.fail('NOT_FOUND', 'Tasdiqlangan buyurtma topilmadi');
  end if;
  if (p ->> 'expected_version')::int is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Yetkazish holati boshqa oynada o‘zgargan. Kartani yangilang.');
  end if;
  if not coalesce(case o.delivery_state
      when 'with_courier' then p_state in ('delivered', 'returned')
      when 'returned' then p_state in ('with_courier', 'canceled')
      when 'delivered' then false
      when 'canceled' then false
      else p_state in ('with_courier', 'canceled')
    end, false) then
    perform app_private.fail('DELIVERY_TRANSITION', 'Bu holatga o‘tib bo‘lmaydi');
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
      -- B2.1: the course end is fixed at delivery (a later product change does not move it).
      v_end := app_private.course_end(o.id, v_today);
      update public.orders set delivery_state = p_state, delivered_at = now(), course_end = v_end,
        delivery_version = delivery_version + 1
      where id = o.id;
      v_who := coalesce(l.owner_id, u.id);  -- no owner: whoever marked it, so the tasks are never lost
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
        now(), coalesce(l.owner_id, u.id), u.id);  -- no owner: whoever marked it, so the task is never lost
    when 'canceled' then
      update public.orders set delivery_state = p_state, delivery_version = delivery_version + 1 where id = o.id;
  end case;

  update public.leads set updated_at = now() where id = l.id;
  perform app_private.event(l.id, u.id, 'delivery', null, null, v_note, jsonb_strip_nulls(jsonb_build_object(
    'delivery', p_state, 'order_id', o.id, 'from', o.delivery_state,
    'courier', c.full_name, 'delivery_date', v_day,
    'reason', case when p_state = 'returned' then v_reason end,
    'course_end', v_end)));
  return jsonb_build_object('state', p_state, 'version', o.delivery_version + 1);
end
$$;
revoke execute on function public.set_order_delivery(uuid, text, jsonb) from public, anon;
grant execute on function public.set_order_delivery(uuid, text, jsonb) to authenticated;


-- Orders delivered before this release: course end from their delivery day (no tasks back-dated).
update public.orders set course_end = app_private.course_end(id, (delivered_at at time zone 'Asia/Tashkent')::date)
where delivery_state = 'delivered' and course_end is null and delivered_at is not null;

-- Demo snapshot: the course end moves with the other dates (same as delivery_date).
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
end
$$;
revoke execute on function app_private.demo_shift_time(interval) from public;
