-- B1 (docs/loyiha.md 17): COD delivery by the company's own couriers.
-- An order after "Zakaz": (not sent) → with_courier → delivered | returned; not sent → canceled;
-- returned → with_courier again (after the operator's call) or canceled.
-- Every step goes through set_order_delivery (one transaction, written to the lead history).

create table public.couriers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(btrim(full_name)) between 1 and 80),
  phone text not null check (phone ~ '^\+998[0-9]{9}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.couriers enable row level security;
-- Every signed-in worker picks a courier on the order; only admin changes the list (function below).
create policy couriers_read on public.couriers for select to authenticated using (true);
revoke all on public.couriers from public, anon, authenticated;
grant select on public.couriers to authenticated;

alter table public.orders
  add column delivery_state text
    check (delivery_state is null or delivery_state in ('with_courier', 'delivered', 'returned', 'canceled')),
  add column delivery_version integer not null default 0,
  add column courier_id uuid references public.couriers (id),
  add column handed_at timestamptz,
  add column delivered_at timestamptz,
  add column returned_at timestamptz,
  add column return_reason text
    check (return_reason is null or return_reason in
      ('refused', 'not_home', 'phone_off', 'wrong_address', 'changed_mind', 'other'));

create index orders_courier_day_idx on public.orders (courier_id, delivery_date) where courier_id is not null;

create function app_private.return_reason_label(p text) returns text
language sql immutable set search_path = '' as $$
  select case p
    when 'refused' then 'Rad etdi'
    when 'not_home' then 'Uyda yo‘q'
    when 'phone_off' then 'Telefon o‘chiq'
    when 'wrong_address' then 'Manzil noto‘g‘ri'
    when 'changed_mind' then 'Fikridan qaytdi'
    when 'other' then 'Boshqa'
  end
$$;

-- p: {id?, full_name, phone, is_active?}. Admin only.
create function public.admin_save_courier(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_name text := btrim(coalesce(p ->> 'full_name', ''));
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_active boolean := coalesce((p ->> 'is_active')::boolean, true);
  v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if length(v_name) < 1 or length(v_name) > 80 then
    perform app_private.fail('COURIER_NAME', 'Kuryer ismini yozing (80 belgigacha)');
  end if;
  if v_phone is null then
    perform app_private.fail('BAD_PHONE', 'Telefon raqami noto‘g‘ri. Masalan: +998 90 123 45 67');
  end if;
  if v_id is null then
    insert into public.couriers (full_name, phone, is_active) values (v_name, v_phone, v_active) returning id into v_id;
  else
    update public.couriers set full_name = v_name, phone = v_phone, is_active = v_active where id = v_id;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Kuryer topilmadi');
    end if;
  end if;
  return v_id;
end
$$;
revoke execute on function public.admin_save_courier(jsonb) from public, anon;
grant execute on function public.admin_save_courier(jsonb) to authenticated;

-- p: {expected_version, courier_id?, delivery_date?, reason?, note?}. Returns {state, version}.
create function public.set_order_delivery(p_order uuid, p_state text, p jsonb default '{}'::jsonb) returns jsonb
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
      update public.orders set delivery_state = p_state, delivered_at = now(), delivery_version = delivery_version + 1
      where id = o.id;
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
    'reason', case when p_state = 'returned' then v_reason end)));
  return jsonb_build_object('state', p_state, 'version', o.delivery_version + 1);
end
$$;
revoke execute on function public.set_order_delivery(uuid, text, jsonb) from public, anon;
grant execute on function public.set_order_delivery(uuid, text, jsonb) to authenticated;

-- Fresh planner statistics for the wider orders row: without them v_leads scans every confirmed
-- order per lead (can_see_lead on each row; /lidlar ~13x slower on a fresh database).
analyze public.orders;
