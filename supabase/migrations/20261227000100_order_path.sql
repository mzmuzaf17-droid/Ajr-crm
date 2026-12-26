-- B1.4 "Zakaz yo'li" (docs/loyiha.md): an operator's order waits for the ROP, then the logistics gives it to a courier
-- and marks Uspeshka or Atkaz. Only additions: orders written before this release count as confirmed.

/* ---- 1. columns ---- */
-- Old rows get 'ok' from the default; every order after this one starts as 'waiting'.
alter table public.orders
  add column approval text not null default 'ok' check (approval in ('waiting', 'rejected', 'ok')),
  add column approved_at timestamptz,
  add column approved_by uuid references public.users (id),
  add column approval_reason text check (approval_reason in ('address', 'total', 'product', 'phone')),
  add column approval_note text check (length(approval_note) <= 300),
  -- the first confirmation: a corrected order is not counted twice in the lead quota
  add column counted_at timestamptz,
  -- money taken by the courier; null: the whole sum (or not delivered yet)
  add column taken_total bigint check (taken_total > 0);
alter table public.orders alter column approval set default 'waiting';
alter table public.order_items add column taken_qty int check (taken_qty >= 0 and taken_qty <= qty);

create index orders_waiting_idx on public.orders (confirmed_at) where status = 'confirmed' and approval = 'waiting';
create index orders_delivery_idx on public.orders (delivery_state, confirmed_at) where status = 'confirmed';

/* ---- 2. who may do what ---- */
-- Logistics is a separate job: it has its own functions below and none of the others.
create or replace function app_private.require_staff() returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users;
begin
  select * into u from public.users where id = auth.uid() and is_active;
  if not found then
    perform app_private.fail('AUTH', 'Tizimga qayta kiring');
  end if;
  return u;
end
$$;

create or replace function app_private.require_user() returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_staff();
begin
  if u.role::text = 'logistics' then
    perform app_private.fail('FORBIDDEN', 'Bu amal logistika uchun ochiq emas');
  end if;
  return u;
end
$$;

create or replace function app_private.require_logistics() returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_staff();
begin
  if u.role::text not in ('logistics', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Bu amal logistika yoki admin uchun');
  end if;
  return u;
end
$$;

revoke execute on function app_private.require_staff(), app_private.require_logistics() from public, anon, authenticated;

-- Not a colleague of the client talk: not in "@", and a mention opens no card.
create or replace function public.staff_list()
 RETURNS TABLE(id uuid, name text, role public.app_role, rop text, my_room boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u public.users := app_private.require_user();
begin
  return query
    select s.id, s.full_name, s.role,
      case when s.role = 'operator' then (
        select r.full_name from public.users r
        where r.room_id = s.room_id and r.role = 'rop' and r.is_active order by r.created_at, r.id limit 1) end,
      coalesce(s.room_id = u.room_id, false)
    from public.users s where s.is_active and s.role::text <> 'logistics'
    order by coalesce(s.room_id = u.room_id, false) desc, s.full_name, s.id;
end
$function$;

create or replace function public.invited_to_lead(p_lead uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select public.current_app_role()::text in ('operator', 'rop', 'admin')
    and exists (select 1 from public.note_mentions where user_id = auth.uid() and lead_id = p_lead)
$function$;

/* ---- 3. writing an order: shared by "Buyurtma urish" and the correction ---- */
-- The sum of {items: [{product_id, qty, price}], total}: with typed line prices it is their sum.
create or replace function app_private.order_total(p jsonb) returns bigint
language plpgsql immutable set search_path = '' as $$
declare
  v_total bigint := nullif(p ->> 'total', '')::bigint;
  v_priced boolean := false;
  v_unpriced boolean := false;
  v_lines bigint;
begin
  if jsonb_typeof(p -> 'items') = 'array' then
    select count(nullif(i ->> 'price', '')) > 0,
           coalesce(bool_or(coalesce(nullif(i ->> 'price', '')::bigint, 0) <= 0), false),
           sum(nullif(i ->> 'price', '')::bigint)
      into v_priced, v_unpriced, v_lines
      from jsonb_array_elements(p -> 'items') i;
    if v_priced and v_unpriced then
      perform app_private.fail('PRICE_REQUIRED', 'Har mahsulot narxini yozing');
    end if;
    if v_priced then
      v_total := v_lines;
    end if;
  end if;
  if v_total is null or v_total <= 0 then
    perform app_private.fail('TOTAL_REQUIRED', 'Buyurtma summasini yozing');
  end if;
  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    perform app_private.fail('ITEMS_REQUIRED', 'Kamida bitta mahsulot tanlang');
  end if;
  return v_total;
end
$$;

create or replace function app_private.write_order_items(p_order uuid, p_items jsonb) returns void
language plpgsql set search_path = '' as $$
declare
  v_item jsonb;
begin
  for v_item in select * from jsonb_array_elements(p_items) loop
    if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid) then
      perform app_private.fail('BAD_PRODUCT', 'Mahsulot topilmadi');
    end if;
    insert into public.order_items (order_id, product_id, qty, price)
    values (p_order, (v_item ->> 'product_id')::uuid, coalesce((v_item ->> 'qty')::int, 1), nullif(v_item ->> 'price', '')::bigint)
    on conflict (order_id, product_id) do update set
      qty = public.order_items.qty + excluded.qty, price = public.order_items.price + excluded.price;
  end loop;
end
$$;

-- The card keeps region, district and street apart: an order address inside them changes only the street.
create or replace function app_private.keep_order_address(p_customer uuid, p_address text) returns void
language plpgsql set search_path = '' as $$
declare
  v_home text;
begin
  if p_address is null then
    return;
  end if;
  select concat_ws(', ', region, district) || ', ' into v_home from public.customers where id = p_customer and district is not null;
  if v_home is null then
    update public.customers set address = p_address where id = p_customer;
  elsif starts_with(p_address, v_home) then
    update public.customers set address = nullif(trim(substr(p_address, length(v_home) + 1)), '') where id = p_customer;
  end if;
end
$$;

revoke execute on function app_private.order_total(jsonb), app_private.write_order_items(uuid, jsonb),
  app_private.keep_order_address(uuid, text) from public, anon, authenticated;

create or replace function public.change_stage(p_lead uuid, p_stage public.lead_stage, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u public.users := app_private.require_user();
  l public.leads;
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_reason public.lost_reason;
  v_attempts int;
  v_task_kind public.task_kind;
  v_order uuid;
  v_own boolean := u.role in ('rop', 'admin');
  v_total bigint;
  v_address text := nullif(trim(coalesce(p #>> '{order,address}', '')), '');
  v_max int := coalesce((app_private.setting('max_attempts') #>> '{}')::int, 5);
begin
  if p_stage = 'confirmed' then
    -- Intake takes the customer lock first. Use the same lock order for
    -- orders, which may also write the customer address.
    perform 1 from public.customers where id = (
      select customer_id from public.leads where id = p_lead and public.can_see_lead(p_lead)
    ) for update;
  end if;
  l := app_private.lead_for_change(p_lead);
  v_attempts := l.attempts;
  if p ? 'expected_version' and (p ->> 'expected_version')::int is distinct from l.stage_version then
    perform app_private.fail('STALE_STAGE', 'Kartadagi etap o‘zgargan. Joriy holatni ko‘rib, qayta urinib ko‘ring.');
  end if;

  -- Allowed moves
  if p_stage = 'new' then
    perform app_private.fail('BAD_STAGE', 'Lidni "Yangi" etapga qaytarib bo‘lmaydi');
  end if;
  if l.stage = 'confirmed' then
    if p_stage = 'confirmed' then
      perform app_private.fail('BAD_STAGE', 'Buyurtma allaqachon tasdiqlangan');
    end if;
    if u.role <> 'admin' then
      perform app_private.fail('FORBIDDEN', 'Tasdiqlangan buyurtmani faqat admin qaytara oladi');
    end if;
    -- The parcel is on its way or paid for: its result is settled first (docs/loyiha.md B1.4).
    if exists (select 1 from public.orders where lead_id = p_lead and status = 'confirmed'
               and delivery_state in ('with_courier', 'delivered')) then
      perform app_private.fail('ORDER_ON_WAY', 'Zakaz kuryerda yoki topshirilgan. Avval natijasini o‘zgartiring');
    end if;
  end if;
  if p_stage = l.stage and p_stage in ('refused', 'invalid') then
    perform app_private.fail('BAD_STAGE', 'Lid allaqachon shu etapda');
  end if;
  if not app_private.is_open(l.stage) and app_private.is_open(p_stage)
     and exists (select 1 from public.leads where customer_id = l.customer_id and pipeline = l.pipeline and id <> l.id and app_private.is_open(stage)) then
    perform app_private.fail('DUPLICATE', 'Bu mijozning boshqa ochiq lidi bor');
  end if;

  -- What each stage needs
  case p_stage
    when 'no_answer' then
      v_attempts := l.attempts + 1;
      v_due := coalesce(v_due, public.next_retry_at(v_attempts));
      v_task_kind := 'retry';
    when 'consulting', 'callback', 'almost' then
      if v_due is null then
        perform app_private.fail('DUE_REQUIRED', case when p_stage = 'almost' then 'Mijoz qachon olishini (sana) tanlang' else 'Qayta qo‘ng‘iroq vaqtini tanlang' end);
      end if;
      v_task_kind := 'callback';
    when 'refused' then
      v_reason := nullif(p ->> 'reason', '')::public.lost_reason;
      if v_reason is null or v_reason not in ('expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other') then
        perform app_private.fail('REASON_REQUIRED', 'Rad etish sababini tanlang');
      end if;
      if v_reason = 'other' and v_note is null then
        perform app_private.fail('NOTE_REQUIRED', '"Boshqa" sabab uchun izoh yozing');
      end if;
    when 'invalid' then
      v_reason := coalesce(nullif(p ->> 'reason', '')::public.lost_reason, 'wrong_number');
      if v_reason not in ('wrong_number', 'duplicate') then
        perform app_private.fail('REASON_REQUIRED', 'Sababni tanlang: noto‘g‘ri raqam yoki dubl');
      end if;
    when 'confirmed' then
      v_total := app_private.order_total(p -> 'order');
    else
      null;
  end case;

  if v_due is not null and v_due < now() - interval '1 minute' then
    perform app_private.fail('DUE_PAST', 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
  end if;

  -- Close the lead's open call tasks (the result was recorded); other tasks stay unless the lead closes.
  update public.tasks set done_at = now(), done_by = u.id
  where lead_id = p_lead and done_at is null and canceled_at is null and kind <> 'other';
  if not app_private.is_open(p_stage) then
    update public.tasks set canceled_at = now()
    where lead_id = p_lead and done_at is null and canceled_at is null;
  end if;

  -- Leaving "confirmed" (admin): the order is canceled.
  if l.stage = 'confirmed' then
    update public.orders set status = 'canceled', canceled_at = now() where lead_id = p_lead and status = 'confirmed';
  end if;

  if p_stage = 'confirmed' then
    insert into public.orders (lead_id, total, address, delivery_date, note, created_by, approval, approved_at, approved_by, counted_at)
    values (p_lead, v_total, v_address,
      nullif(p #>> '{order,delivery_date}', '')::date, nullif(trim(coalesce(p #>> '{order,note}', '')), ''), u.id,
      -- An operator's order waits for the ROP; what the ROP or the admin writes is confirmed by them at once.
      case when v_own then 'ok' else 'waiting' end, case when v_own then now() end, case when v_own then u.id end,
      case when v_own then now() end)
    returning id into v_order;
    perform app_private.write_order_items(v_order, p #> '{order,items}');
    perform app_private.keep_order_address(l.customer_id, v_address);
  end if;

  if v_task_kind is not null then
    insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
    values (p_lead, v_task_kind, v_due, coalesce(l.owner_id, case when u.role = 'operator' then u.id end), u.id);
  end if;

  update public.leads set
    stage = p_stage,
    stage_version = stage_version + 1,
    attempts = v_attempts,
    stage_changed_at = now(),
    updated_at = now(),
    owner_id = coalesce(owner_id, case when u.role = 'operator' then u.id end),
    first_call_at = case when v_reason = 'duplicate' then first_call_at else coalesce(first_call_at, now()) end,
    contacted_at = case when p_stage in ('consulting', 'callback', 'almost', 'confirmed', 'refused') then coalesce(contacted_at, now()) else contacted_at end,
    confirmed_at = case when p_stage = 'confirmed' then now() end,
    closed_at = case when app_private.is_open(p_stage) then null else now() end,
    lost_reason = v_reason,
    lost_note = case when p_stage in ('refused', 'invalid') then v_note end
  where id = p_lead;

  perform app_private.event(p_lead, u.id, case when p_stage = 'confirmed' then 'order' else 'stage' end::public.event_kind,
    l.stage, p_stage, v_note,
    jsonb_strip_nulls(jsonb_build_object('due_at', v_due, 'reason', v_reason, 'attempt', case when p_stage = 'no_answer' then v_attempts end,
      'total', v_total, 'order_id', v_order)));

  return jsonb_build_object('id', p_lead, 'stage', p_stage, 'attempts', v_attempts, 'due_at', v_due,
    'suggest_close', p_stage = 'no_answer' and v_attempts >= v_max);
end
$function$;

/* ---- 4. the ROP ---- */
create or replace function app_private.approval_reason_label(p text) returns text
language sql immutable set search_path = '' as $$
  select case p
    when 'address' then 'manzil'
    when 'total' then 'summa'
    when 'product' then 'mahsulot'
    when 'phone' then 'telefon'
  end
$$;

-- Who gets the task about an order: the lead's owner, else the ROP of the room, else the admin (first the one who acts).
-- Never the logistics: they have no task list.
create or replace function app_private.order_task_owner(l public.leads, p_actor uuid) returns uuid
language sql stable set search_path = '' as $$
  select coalesce(l.owner_id, (
    select r.id from public.users r where r.room_id = l.room_id and r.role = 'rop' and r.is_active
    order by r.created_at, r.id limit 1), (
    select a.id from public.users a where a.role = 'admin' and a.is_active
    order by (a.id = p_actor) desc, a.created_at, a.id limit 1))
$$;

revoke execute on function app_private.approval_reason_label(text), app_private.order_task_owner(public.leads, uuid)
  from public, anon, authenticated;

/** The ROP of the room (or the admin) confirms the order, or gives it back to the operator with what to correct.
 *  An order already confirmed can be taken back too, while it has not left with a courier. */
create or replace function public.review_order(p_order uuid, p_ok boolean, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid;
  l public.leads;
  o public.orders;
  v_reason text := nullif(p ->> 'reason', '');
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
begin
  -- Lock order: lead, then order (same as change_stage).
  select lead_id into v_lead from public.orders where id = p_order;
  if v_lead is null or not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  l := app_private.lead_for_change(v_lead);
  if (u.role = 'admin' or (u.role = 'rop' and u.room_id = l.room_id)) is not true then
    perform app_private.fail('FORBIDDEN', 'Zakazni xona ROPi yoki admin tasdiqlaydi');
  end if;
  select * into o from public.orders where id = p_order and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  if (p ->> 'expected_version')::int is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Zakaz boshqa oynada o‘zgargan. Yangilab, qayta ko‘ring.');
  end if;
  if p_ok is null or o.delivery_state is not null or not (o.approval = 'waiting' or (o.approval = 'ok' and not p_ok)) then
    perform app_private.fail('REVIEW_DONE', 'Bu zakaz tasdiq kutmayapti');
  end if;
  if length(v_note) > 300 then
    perform app_private.fail('NOTE_LONG', 'Izoh 300 belgidan oshmasin');
  end if;

  if p_ok then
    update public.orders set approval = 'ok', approved_at = now(), approved_by = u.id, counted_at = coalesce(counted_at, now()),
      approval_reason = null, approval_note = null, delivery_version = delivery_version + 1
    where id = o.id;
  else
    if app_private.approval_reason_label(v_reason) is null then
      perform app_private.fail('REASON_REQUIRED', 'Nimani tuzatish kerakligini tanlang');
    end if;
    update public.orders set approval = 'rejected', approved_at = null, approved_by = null,
      approval_reason = v_reason, approval_note = v_note, delivery_version = delivery_version + 1
    where id = o.id;
    insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
    values (l.id, 'other', 'ROP zakazni qaytardi: ' || app_private.approval_reason_label(v_reason),
      now(), app_private.order_task_owner(l, u.id), u.id);
  end if;

  update public.leads set updated_at = now() where id = l.id;
  perform app_private.event(l.id, u.id, 'delivery', null, null, v_note, jsonb_strip_nulls(jsonb_build_object(
    'delivery', case when p_ok then 'approved' else 'rejected' end, 'order_id', o.id,
    'reason', case when not p_ok then v_reason end)));
  return jsonb_build_object('approval', case when p_ok then 'ok' else 'rejected' end, 'version', o.delivery_version + 1);
end
$$;

/** The operator corrects the order and sends it again: to the ROP, or straight to the logistics after an Atkaz in which
 *  the address, the sum and the products stayed the same. */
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
    -- After an Atkaz it is a parcel to send again.
    delivery_state = null, courier_id = null, handed_at = null, returned_at = null, return_reason = null,
    delivery_version = delivery_version + 1
  where id = o.id;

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

/* ---- 5. the logistics ---- */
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

/* ---- 6. lists ---- */
create view public.v_order_desk with (security_invoker = true) as
select o.id as order_id, o.lead_id, l.room_id, r.name as room_name, s.full_name as operator_name,
  o.confirmed_at as placed_at, o.delivery_date, o.approval, o.delivery_state, o.delivery_version,
  case
    when o.delivery_state = 'with_courier' then 'way'
    when o.delivery_state in ('delivered', 'returned') then 'done'
    when o.delivery_state = 'canceled' then 'canceled'
    when o.approval = 'ok' then 'give'
    else o.approval
  end as step,
  c.full_name, c.phone_e164 as phone, c.region,
  coalesce(nullif(btrim(o.address), ''), concat_ws(', ', c.region, c.district, c.address)) as address, o.note, o.total,
  o.taken_total, o.courier_id, k.full_name as courier_name, o.return_reason,
  coalesce(o.delivered_at, o.returned_at) as finished_at,
  coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', i.qty, 'taken', i.taken_qty)
      order by p.sort, p.name)
    from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id), '[]'::jsonb) as items
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
left join public.rooms r on r.id = l.room_id
left join public.users s on s.id = o.created_by
left join public.couriers k on k.id = o.courier_id
where o.status = 'confirmed' and l.stage = 'confirmed';
revoke all on public.v_order_desk from public, anon;
grant select on public.v_order_desk to authenticated;

/** The logistics page: confirmed orders to send, on the way, and the results of the last 30 days. Only the order, name,
 *  phone and address: no lead, operator, questionnaire or talk. */
create or replace function public.logistics_orders(p_step text, p_q text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_logistics();
  v_q text := nullif(btrim(coalesce(p_q, '')), '');
  v_digits text := regexp_replace(coalesce(p_q, ''), '\D', '', 'g');
  v_name text := '%' || regexp_replace(coalesce(v_q, ''), '([%_\\])', '\\\1', 'g') || '%';
  v_result jsonb;
begin
  if p_step is null or p_step not in ('give', 'way', 'done') then
    perform app_private.fail('BAD_STEP', 'Bo‘limni tanlang');
  end if;
  with d as materialized (
    select * from public.v_order_desk x
    where (x.step in ('give', 'way') or (x.step = 'done' and x.finished_at >= now() - interval '30 days'))
      and (v_q is null or x.full_name ilike v_name or (length(v_digits) >= 4 and x.phone like '%' || v_digits || '%'))
  ), page as (
    select *, row_number() over (order by case when p_step = 'done' then finished_at end desc,
        case when p_step <> 'done' then delivery_date end nulls first, placed_at, order_id) as n
    from d where step = p_step
    order by n limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'counts', jsonb_build_object(
      'give', (select count(*) from d where step = 'give'),
      'way', (select count(*) from d where step = 'way'),
      'done', (select count(*) from d where step = 'done')),
    'total', (select count(*) from d where step = p_step),
    'sum', (select coalesce(sum(case when delivery_state = 'returned' then 0 else coalesce(taken_total, total) end), 0) from d where step = p_step),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
        'order_id', order_id, 'version', delivery_version, 'full_name', full_name, 'phone', phone, 'address', address,
        'note', note, 'items', items, 'total', total, 'taken_total', taken_total, 'delivery_date', delivery_date,
        'state', delivery_state, 'courier_id', courier_id, 'courier_name', courier_name, 'return_reason', return_reason,
        'finished_at', finished_at) order by n) from page), '[]'::jsonb)
  ) into v_result;
  return v_result;
end
$$;

/** "Kuryerlar" for the logistics: every room, the last 30 days and later. */
create or replace function public.logistics_courier_day(p_day date)
returns table (order_id uuid, courier_id uuid, courier_name text, courier_phone text, delivery_state text, return_reason text,
  full_name text, phone text, region text, address text, note text, items text, total bigint, received bigint)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app_private.require_logistics();
  return query
    select d.order_id, d.courier_id, d.courier_name, d.courier_phone, d.delivery_state, d.return_reason,
      d.full_name, d.phone, d.region, d.address, d.note, d.items, d.total, d.received
    from public.v_courier_day d
    where d.delivery_date = p_day and p_day >= (now() at time zone 'Asia/Tashkent')::date - 30;
end
$$;

/** A copied phone is written to the history, as on the card. */
create or replace function public.log_order_phone_copy(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_logistics();
  v_lead uuid;
begin
  select x.lead_id into v_lead from public.v_order_desk x
  where x.order_id = p_order
    and (x.step in ('give', 'way') or (x.step = 'done' and x.finished_at >= now() - interval '30 days'));
  if v_lead is null then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  perform app_private.event(v_lead, u.id, 'phone_viewed', null, null, null, jsonb_build_object('copy', true, 'order_id', p_order));
end
$$;

revoke execute on function public.review_order(uuid, boolean, jsonb), public.update_order(uuid, jsonb),
  public.logistics_orders(text, text, int, int), public.logistics_courier_day(date), public.log_order_phone_copy(uuid)
  from public, anon;
grant execute on function public.review_order(uuid, boolean, jsonb), public.update_order(uuid, jsonb),
  public.logistics_orders(text, text, int, int), public.logistics_courier_day(date), public.log_order_phone_copy(uuid)
  to authenticated;

/* ---- 7. an order counts after the ROP confirms it, on the day it was placed ---- */
create or replace function public.plan_status(p_user uuid DEFAULT NULL::uuid, p_day date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with d as (select coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date) as day, coalesce(p_user, auth.uid()) as uid),
  u as (select x.id, x.room_id from public.users x, d where x.id = d.uid),
  b as (select * from public.local_month_bounds((select day from d))),
  p as (select coalesce((select amount from public.plans, d where user_id = d.uid and month = date_trunc('month', d.day)::date), 0) as plan),
  s as (
    select coalesce(sum(o.total) filter (where true), 0)::bigint as sold,
      coalesce(sum(o.total) filter (where (o.confirmed_at at time zone 'Asia/Tashkent')::date = (select day from d)), 0)::bigint as sold_today,
      count(*)::int as orders
    from public.orders o, b, d
    where o.status = 'confirmed' and o.approval = 'ok' and o.created_by = d.uid and o.confirmed_at >= b.starts and o.confirmed_at < b.ends
  ),
  w as (select public.workdays_left((select room_id from u), (select day from d)) as left_days)
  select jsonb_build_object(
    'plan', p.plan, 'sold', s.sold, 'sold_today', s.sold_today, 'orders', s.orders,
    'remaining', greatest(p.plan - s.sold, 0),
    'days_left', w.left_days,
    -- needed today = what was left this morning ÷ working days left (today included), up to whole 1 000 so'm
    'today_needed', (ceil(
      case when w.left_days > 0 then greatest(p.plan - (s.sold - s.sold_today), 0)::numeric / w.left_days
           else greatest(p.plan - s.sold, 0)::numeric end / 1000) * 1000)::bigint,
    'progress', case when p.plan > 0 then round(100.0 * s.sold / p.plan) else null end
  ) from p, s, w
$function$;

create or replace function public.rating(p_period text DEFAULT 'month'::text, p_day date DEFAULT NULL::date)
 RETURNS TABLE(place integer, user_id uuid, full_name text, orders integer, total bigint, plan bigint, progress integer, is_me boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  u public.users := app_private.require_user();
  d date := coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date);
  v_from timestamptz;
  v_to timestamptz;
begin
  if p_period = 'day' then
    v_from := d::timestamp at time zone 'Asia/Tashkent';
    v_to := (d + 1)::timestamp at time zone 'Asia/Tashkent';
  elsif p_period = 'month' then
    select b.starts, b.ends into v_from, v_to from public.local_month_bounds(d) b;
  else
    perform app_private.fail('BAD_PERIOD', 'Davrni tanlang: bugun yoki oy');
  end if;

  return query
  with ops as (
    select x.id, x.full_name from public.users x
    where x.role = 'operator' and x.is_active
      and (u.role = 'admin' or (u.room_id is not null and x.room_id = u.room_id))
  ),
  s as (
    select o.created_by as uid, count(*)::int as n, sum(o.total)::bigint as total
    from public.orders o
    where o.status = 'confirmed' and o.approval = 'ok' and o.confirmed_at >= v_from and o.confirmed_at < v_to
      and o.created_by in (select id from ops)
    group by o.created_by
  ),
  r as (
    select ops.id, ops.full_name, coalesce(s.n, 0) as n, coalesce(s.total, 0)::bigint as total,
      case when p_period = 'month' then
        (select p.amount from public.plans p where p.user_id = ops.id and p.month = date_trunc('month', d)::date)
      end as plan
    from ops left join s on s.uid = ops.id
  )
  select (rank() over (order by r.n desc, r.total desc))::int, r.id, r.full_name, r.n, r.total,
    -- the plan amount follows plans RLS: own plan for an operator, all for ROP / admin; others see only the %
    case when u.role <> 'operator' or r.id = u.id then r.plan end,
    case when r.plan > 0 then round(100.0 * r.total / r.plan)::int end,
    r.id = u.id
  from r
  order by 1, r.full_name;
end
$function$;

create or replace function public.rooms_rating(p_period text DEFAULT 'month'::text, p_day date DEFAULT NULL::date)
 RETURNS TABLE(place integer, room_id uuid, room text, rop text, operators integer, orders integer, total bigint, progress integer, is_mine boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
#variable_conflict use_column
declare
  u public.users := app_private.require_user();
  d date := coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date);
  v_from timestamptz;
  v_to timestamptz;
begin
  if p_period = 'day' then
    v_from := d::timestamp at time zone 'Asia/Tashkent';
    v_to := (d + 1)::timestamp at time zone 'Asia/Tashkent';
  elsif p_period = 'month' then
    select b.starts, b.ends into v_from, v_to from public.local_month_bounds(d) b;
  else
    perform app_private.fail('BAD_PERIOD', 'Davrni tanlang: bugun yoki oy');
  end if;

  return query
  with ops as (
    select x.id, x.room_id as rid,
      case when p_period = 'month' then
        (select p.amount from public.plans p where p.user_id = x.id and p.month = date_trunc('month', d)::date)
      end as plan
    from public.users x where x.role = 'operator' and x.is_active and x.room_id is not null
  ),
  s as (
    select o.created_by as uid, count(*)::int as n, sum(o.total)::bigint as total
    from public.orders o
    where o.status = 'confirmed' and o.approval = 'ok' and o.confirmed_at >= v_from and o.confirmed_at < v_to
      and o.created_by in (select id from ops)
    group by o.created_by
  ),
  r as (
    select ops.rid, count(*)::int as people, coalesce(sum(s.n), 0)::int as n,
      coalesce(sum(s.total), 0)::bigint as total, coalesce(sum(ops.plan), 0)::bigint as plan
    from ops left join s on s.uid = ops.id
    group by ops.rid
  )
  select (rank() over (order by r.n desc, r.total desc))::int, rm.id, rm.name,
    (select string_agg(x.full_name, ', ' order by x.full_name) from public.users x
      where x.room_id = rm.id and x.role = 'rop' and x.is_active),
    r.people, r.n, r.total,
    case when r.plan > 0 then round(100.0 * r.total / r.plan)::int end,
    coalesce(rm.id = u.room_id, false)
  from r join public.rooms rm on rm.id = r.rid
  where rm.is_active
  order by 1, rm.name;
end
$function$;

create or replace function public.home_summary(p_now timestamp with time zone DEFAULT now())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u public.users := app_private.require_user();
  l_now timestamp := p_now at time zone 'Asia/Tashkent';
  l_day timestamp := date_trunc('day', l_now);
  l_month timestamp := date_trunc('month', l_now);
  l_year timestamp := date_trunc('year', l_now);
  -- the chart also looks at yesterday and at last month
  l_from timestamp := least(l_year, l_month - interval '1 month');
  result jsonb;
begin
  with o as materialized (
    select x.total, x.status = 'confirmed' and x.approval = 'ok' as counted, x.confirmed_at at time zone 'Asia/Tashkent' as at
    from public.orders x
    where x.confirmed_at >= l_from at time zone 'Asia/Tashkent' and x.confirmed_at <= p_now
      and (u.role = 'admin'
        or (u.role = 'operator' and x.created_by = u.id)
        or (u.role = 'rop' and exists (select 1 from public.leads l where l.id = x.lead_id and l.room_id = u.room_id)))
  ),
  by_day as (select at::date as day, sum(total)::bigint as total from o group by 1),
  td as materialized (select total, at from o where at >= l_day),
  mo as (
    select coalesce(sum(total), 0)::bigint as placed_sum, count(*)::int as placed_count,
      coalesce(sum(total) filter (where counted), 0)::bigint as confirmed_sum,
      (count(*) filter (where counted))::int as confirmed_count
    from o where at >= l_month
  ),
  my_leads as (
    select l.id, l.stage, l.created_at from public.leads l
    where l.pipeline = 'lidlar' and (l.stage = 'almost' or l.created_at >= l_month at time zone 'Asia/Tashkent')
      and (u.role = 'admin' or (u.role = 'operator' and l.owner_id = u.id) or (u.role = 'rop' and l.room_id = u.room_id))
  ),
  le as (
    select
      (count(*) filter (where created_at >= l_month at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads,
      (count(*) filter (where created_at >= l_day at time zone 'Asia/Tashkent'
        and created_at <= p_now))::int as leads_today,
      (count(*) filter (where stage = 'almost'))::int as expected,
      (count(*) filter (where stage = 'almost' and (
        select min(t.due_at) from public.tasks t
        where t.lead_id = my_leads.id and t.done_at is null and t.canceled_at is null
      ) < (l_day + interval '1 day') at time zone 'Asia/Tashkent'))::int as expected_today
    from my_leads
  ),
  -- today: how much was sold by every full hour, and by now
  hours as (
    select h * 60 as minute, l_day + make_interval(hours => h) as till
    from generate_series(
      least(9, extract(hour from l_now)::int, (select extract(hour from min(at))::int from td)),
      extract(hour from l_now)::int) h
    where h * 60 < extract(hour from l_now) * 60 + extract(minute from l_now)
    union all
    -- now: everything sold so far
    select (extract(hour from l_now) * 60 + extract(minute from l_now))::int, null
  ),
  days as (select d::date as day from generate_series(l_month, l_day, interval '1 day') d),
  months as (
    select m, coalesce((select sum(total) from by_day where day >= m and day < m + interval '1 month'), 0)::bigint as total
    from generate_series(l_year, l_month, interval '1 month') m
  )
  select jsonb_build_object(
    'today', to_char(l_day, 'YYYY-MM-DD'),
    'placed_sum', mo.placed_sum, 'placed_count', mo.placed_count,
    'confirmed_sum', mo.confirmed_sum, 'confirmed_count', mo.confirmed_count,
    'leads', le.leads, 'leads_today', le.leads_today,
    'expected', le.expected, 'expected_today', le.expected_today,
    -- pay is personal: only the operator's own
    'pay', case when u.role = 'operator' then public.pay_calc(mo.confirmed_sum) end,
    'day', jsonb_build_object(
      'total', (select coalesce(sum(total), 0)::bigint from td),
      -- yesterday by the same time
      'before', (select coalesce(sum(total), 0)::bigint from o
        where at >= l_day - interval '1 day' and at <= l_now - interval '1 day'),
      'points', (select jsonb_agg(jsonb_build_object('minute', h.minute, 'sum',
          (select coalesce(sum(total), 0)::bigint from td where h.till is null or at < h.till))
        order by h.minute) from hours h)),
    'month', jsonb_build_object(
      'total', mo.placed_sum,
      -- last month by the same day and time (a shorter month ends earlier)
      'before', (select coalesce(sum(total), 0)::bigint from o
        where at >= l_month - interval '1 month' and at < l_month
          and at <= l_month - interval '1 month' + (l_now - l_month)),
      'points', (select jsonb_agg(jsonb_build_object('day', extract(day from d.day)::int, 'sum',
          (select coalesce(sum(total), 0)::bigint from by_day b where b.day >= l_month and b.day <= d.day))
        order by d.day) from days d)),
    'year', jsonb_build_object(
      'total', (select sum(total)::bigint from months),
      'points', (select jsonb_agg(jsonb_build_object('month', extract(month from m)::int, 'sum', total) order by m) from months),
      -- growth: the first month with sales against the last finished one (the current month is not over)
      'first', (select jsonb_build_object('month', extract(month from m)::int, 'sum', total)
        from months where total > 0 and m < l_month order by m limit 1),
      'last', (select jsonb_build_object('month', extract(month from m)::int, 'sum', total)
        from months where m = l_month - interval '1 month'))
  ) into result
  from mo, le;
  return result;
end
$function$;

-- Lead quota: an order opens new leads when it is confirmed.
create or replace function app_private.lead_turns(p_room uuid)
 RETURNS TABLE(user_id uuid, name text, today integer, given integer, sold bigint, since timestamp with time zone, ready boolean, turn integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with r as (
    select *, date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent' as midnight
    from public.rooms where id = p_room
  ), o as (
    select u.id, u.full_name, greatest(p.started_at, r.lead_mode_at) as since, r.midnight, r.lead_mode, r.quota_leads, r.quota_sum
    from r join public.users u on u.room_id = r.id and u.role = 'operator' and u.is_active
    left join app_private.lead_portions p on p.user_id = u.id
  ), n as (
    select o.*, l.today, l.given, l.last_at, s.sold
    from o
    cross join lateral (
      select count(*) filter (where e.created_at >= o.midnight)::int as today,
        count(*) filter (where e.created_at >= o.since)::int as given, max(e.created_at) as last_at
      from public.leads l join public.lead_events e on e.lead_id = l.id and e.kind = 'assigned'
        and e.data ->> 'to' = o.id::text and e.data ->> 'from' is null
      where l.owner_id = o.id and l.pipeline = 'lidlar' and l.assigned_at >= least(o.midnight, o.since)
    ) l
    -- Strictly after: the order that opened these N leads was written in the same transaction and is already spent.
    cross join lateral (
      select coalesce(sum(x.total), 0)::bigint as sold from public.orders x
      where x.created_by = o.id and x.status = 'confirmed' and x.approval = 'ok'
        and coalesce(x.counted_at, x.confirmed_at) > o.since
    ) s
  ), w as (
    select n.*, n.given >= n.quota_leads and n.sold >= n.quota_sum as earned from n
  ), v as (
    select w.*, coalesce(w.lead_mode = 'auto' or (w.lead_mode = 'quota' and (w.given < w.quota_leads or w.earned)), false) as ok
    from w
  )
  select v.id, v.full_name, v.today, v.given, v.sold, v.since, v.ok,
    row_number() over (order by v.ok desc,
      case when v.lead_mode = 'auto' then v.today when v.earned then 0 else v.given end,
      v.last_at nulls first, v.id)::int
  from v
$function$;

create trigger order_approved_brings_leads after update of approval on public.orders
for each row when (new.approval = 'ok' and old.approval <> 'ok') execute function app_private.order_brings_leads();

/* ---- 8. reports: confirmed orders; money of a delivery is what the courier took ---- */
create or replace function app_private.course_end(p_order uuid, p_day date)
 RETURNS date
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select p_day + coalesce(max(coalesce(i.taken_qty, i.qty) * p.course_days), 30)
  from public.order_items i join public.products p on p.id = i.product_id
  where i.order_id = p_order
$function$;

create or replace view public.v_orders with (security_invoker = true) as
 SELECT o.id,
    o.lead_id,
    o.total,
    o.address,
    o.delivery_date,
    o.note,
    o.created_by,
    o.confirmed_at,
    l.source_id,
    l.product_id,
    c.full_name,
    (( SELECT COALESCE(sum(i.qty), (0)::bigint) AS "coalesce"
           FROM public.order_items i
          WHERE (i.order_id = o.id)))::integer AS qty
   FROM ((public.orders o
     JOIN public.leads l ON ((l.id = o.lead_id)))
     JOIN public.customers c ON ((c.id = l.customer_id)))
  WHERE (o.status = 'confirmed'::public.order_status) AND o.approval = 'ok';

create or replace view public.v_order_outcomes with (security_invoker = true) as
 SELECT o.id AS order_id,
    o.lead_id,
    o.confirmed_at,
    o.total,
    o.created_by AS operator_id,
    u.full_name AS operator_name,
    l.product_id,
    p.name AS product_name,
    l.source_id,
    s.name AS source_name,
    NULLIF(btrim(c.region), ''::text) AS region,
    o.courier_id,
    k.full_name AS courier_name,
    o.delivery_state,
    (o.handed_at IS NOT NULL) AS handed,
    (o.delivery_state = 'delivered'::text) AS delivered,
    ((o.handed_at IS NOT NULL) AND (o.delivery_state = ANY (ARRAY['returned'::text, 'canceled'::text]))) AS returned,
    (o.delivery_state = 'with_courier'::text) AS in_transit,
    COALESCE(o.taken_total, o.total) AS received
   FROM ((((((public.orders o
     JOIN public.leads l ON ((l.id = o.lead_id)))
     JOIN public.customers c ON ((c.id = l.customer_id)))
     LEFT JOIN public.users u ON ((u.id = o.created_by)))
     LEFT JOIN public.products p ON ((p.id = l.product_id)))
     LEFT JOIN public.sources s ON ((s.id = l.source_id)))
     LEFT JOIN public.couriers k ON ((k.id = o.courier_id)))
  WHERE (o.status = 'confirmed'::public.order_status) AND o.approval = 'ok';

create or replace view public.v_customer_value with (security_invoker = true) as
 SELECT l.customer_id,
    (count(*))::integer AS deliveries,
    (sum(COALESCE(o.taken_total, o.total)))::bigint AS ltv,
    min(o.delivered_at) AS first_delivered_at,
    max(o.delivered_at) AS last_delivered_at
   FROM (public.orders o
     JOIN public.leads l ON ((l.id = o.lead_id)))
  WHERE ((o.status = 'confirmed'::public.order_status) AND (o.delivery_state = 'delivered'::text))
  GROUP BY l.customer_id;

create or replace view public.v_courier_day with (security_invoker = true) as
 SELECT o.id AS order_id,
    o.lead_id,
    o.courier_id,
    k.full_name AS courier_name,
    k.phone AS courier_phone,
    o.delivery_date,
    o.delivery_state,
    o.return_reason,
    o.handed_at,
    c.full_name,
    c.phone_e164 AS phone,
    c.region,
    COALESCE(NULLIF(btrim(o.address), ''::text), c.address) AS address,
    o.note,
    COALESCE(( SELECT string_agg(((p.name || ' × '::text) || i.qty), ', '::text ORDER BY p.sort, p.name) AS string_agg
           FROM (public.order_items i
             JOIN public.products p ON ((p.id = i.product_id)))
          WHERE (i.order_id = o.id)), ''::text) AS items,
    (( SELECT COALESCE(sum(i.qty), (0)::bigint) AS "coalesce"
           FROM public.order_items i
          WHERE (i.order_id = o.id)))::integer AS qty,
    o.total,
    u.full_name AS owner_name,
    COALESCE(o.taken_total, o.total) AS received
   FROM ((((public.orders o
     JOIN public.couriers k ON ((k.id = o.courier_id)))
     JOIN public.leads l ON ((l.id = o.lead_id)))
     JOIN public.customers c ON ((c.id = l.customer_id)))
     LEFT JOIN public.users u ON ((u.id = l.owner_id)))
  WHERE ((o.status = 'confirmed'::public.order_status) AND (o.courier_id IS NOT NULL) AND (o.delivery_state = ANY (ARRAY['with_courier'::text, 'delivered'::text, 'returned'::text])));

create or replace view public.v_leads with (security_invoker = true) as
 SELECT l.id,
    l.stage,
    l.attempts,
    l.lost_reason,
    l.lost_note,
    l.note,
    l.is_repeat,
    l.owner_id,
    l.created_at,
    l.stage_changed_at,
    l.first_call_at,
    l.contacted_at,
    l.confirmed_at,
    l.closed_at,
    l.updated_at,
    (l.stage = ANY (ARRAY['new'::public.lead_stage, 'no_answer'::public.lead_stage, 'consulting'::public.lead_stage, 'callback'::public.lead_stage, 'almost'::public.lead_stage])) AS is_open,
    c.id AS customer_id,
    c.full_name,
    c.phone_masked,
    c.phone_last4,
    c.region,
    c.address,
    l.product_id,
    p.name AS product_name,
    l.source_id,
    s.name AS source_name,
    s.kind AS source_kind,
    t.id AS next_task_id,
    t.kind AS next_task_kind,
    t.due_at AS next_due,
    o.id AS order_id,
    o.total AS order_total,
    c.phone_e164,
    ow.full_name AS owner_name,
    l.assigned_at,
    l.room_id,
    r.name AS room_name,
    l.pipeline,
    l.stage_version,
    c.district,
    o.approval AS order_approval,
    o.delivery_state AS order_delivery,
    o.return_reason AS order_return_reason
   FROM (((((((public.leads l
     JOIN public.customers c ON ((c.id = l.customer_id)))
     JOIN public.sources s ON ((s.id = l.source_id)))
     LEFT JOIN public.products p ON ((p.id = l.product_id)))
     LEFT JOIN public.users ow ON ((ow.id = l.owner_id)))
     LEFT JOIN public.rooms r ON ((r.id = l.room_id)))
     LEFT JOIN LATERAL ( SELECT tasks.id,
            tasks.kind,
            tasks.due_at
           FROM public.tasks
          WHERE ((tasks.lead_id = l.id) AND (tasks.done_at IS NULL) AND (tasks.canceled_at IS NULL))
          ORDER BY tasks.due_at
         LIMIT 1) t ON (true))
     LEFT JOIN public.orders o ON (((o.lead_id = l.id) AND (o.status = 'confirmed'::public.order_status))));

create or replace function public.buyout_report(p_from date, p_to date, p_source uuid DEFAULT NULL::uuid, p_product uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
      coalesce(sum(received) filter (where delivered), 0)::bigint as delivered_sum,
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
      coalesce(sum(received) filter (where delivered), 0)::bigint as delivered_sum,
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
$function$;

create or replace function public.repeat_report(p_from date, p_to date, p_source uuid DEFAULT NULL::uuid, p_product uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  -- Buyers of the period first (index on delivered_at), then every purchase of those customers through the
  -- customer and lead indexes. The array keeps the plan linear: row-level security hides row counts from the planner.
  with life as materialized (
    select l.customer_id, l.product_id, l.source_id, o.created_by, coalesce(o.taken_total, o.total) as total, o.delivered_at,
      row_number() over (partition by l.customer_id order by o.delivered_at, o.id) as n,
      sum(coalesce(o.taken_total, o.total)) over (partition by l.customer_id) as ltv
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
$function$;

create or replace function public.ad_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_result jsonb;
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Tashkent';
  v_to timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Tashkent';
begin
  if (app_private.require_user()).role not in ('admin', 'rop') then
    perform app_private.fail('FORBIDDEN', 'Reklama hisoboti faqat ROP va admin uchun');
  end if;
  with sp as (
    select source_id, sum(amount)::bigint as spend, count(*) as spend_days
    from public.ad_spend where day between p_from and p_to group by source_id
  ),
  ld as (
    select l.source_id, count(*) as leads,
      count(o.id) as confirmed, coalesce(sum(o.total), 0)::bigint as confirmed_sum,
      count(o.id) filter (where o.delivery_state = 'delivered') as delivered,
      coalesce(sum(coalesce(o.taken_total, o.total)) filter (where o.delivery_state = 'delivered'), 0)::bigint as delivered_sum,
      count(o.id) filter (where o.delivery_state is null or o.delivery_state = 'with_courier') as waiting
    from public.leads l
    left join public.orders o on o.lead_id = l.id and o.status = 'confirmed' and o.approval = 'ok'
    where l.created_at >= v_from and l.created_at < v_to and l.pipeline = 'lidlar'
    group by l.source_id
  ),
  s as (
    select src.id, src.name, coalesce(sp.spend, 0) as spend, coalesce(sp.spend_days, 0) as spend_days,
      coalesce(ld.leads, 0) as leads, coalesce(ld.confirmed, 0) as confirmed,
      coalesce(ld.confirmed_sum, 0) as confirmed_sum, coalesce(ld.delivered, 0) as delivered,
      coalesce(ld.delivered_sum, 0) as delivered_sum, coalesce(ld.waiting, 0) as waiting
    from public.sources src
    left join sp on sp.source_id = src.id
    left join ld on ld.source_id = src.id
    where sp.source_id is not null or ld.source_id is not null
  ),
  t as (
    select paid, coalesce(sum(spend), 0)::bigint as spend, coalesce(sum(leads), 0)::bigint as leads,
      coalesce(sum(confirmed), 0)::bigint as confirmed, coalesce(sum(confirmed_sum), 0)::bigint as confirmed_sum,
      coalesce(sum(delivered), 0)::bigint as delivered, coalesce(sum(delivered_sum), 0)::bigint as delivered_sum,
      coalesce(sum(waiting), 0)::bigint as waiting
    from (values (true), (false)) v (paid)
    left join s on s.spend > 0 or not v.paid
    group by paid
  )
  select jsonb_build_object(
    'days', p_to - p_from + 1,
    'rows', coalesce((
      select jsonb_agg(app_private.ad_line(id, name, spend, spend_days, leads, confirmed, confirmed_sum, delivered,
        delivered_sum, waiting) order by spend desc, leads desc, name) from s), '[]'::jsonb),
    'paid', (select app_private.ad_line(null, 'Reklama jami', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where paid),
    'all', (select app_private.ad_line(null, 'Hamma manbalar', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where not paid)
  ) into v_result;
  return v_result;
end
$function$;
