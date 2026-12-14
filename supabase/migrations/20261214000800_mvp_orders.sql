-- MVP step 9 (docs/loyiha.md 17): order flow.
-- Status "Yangi" is the existing 'confirmed' value (the operator's order); then
-- approved (ROP of the room or admin) → handed (logistics, picks a courier) → success | refused (logistics).
-- The lead follows the result: success → "Muvaffaqiyatli", refused → "Rad etildi" with the reason.
-- Each step keeps when and who; the history gets an 'order' event. Order roles read through definer functions only.
-- change_stage: copy of 20261214000600 + course days (required) + no move back after approval.
-- v_leads: copy of 20261214000600; the order sum shows for every non-canceled order.

-- One active order per lead, whatever its status (the old index covered only 'confirmed'); also keeps the v_leads join on an index.
drop index public.orders_one_confirmed_per_lead;
create unique index orders_one_active_per_lead on public.orders (lead_id) where status <> 'canceled';

create or replace function public.change_stage(p_lead uuid, p_stage public.lead_stage, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads;
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_reason public.lost_reason;
  v_reason_id uuid;
  v_reason_code public.lost_reason;
  v_attempts int;
  v_task_kind public.task_kind;
  v_order uuid;
  v_total bigint;
  v_course int;
  v_item jsonb;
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
  -- "Muvaffaqiyatli" follows the order result (logistics), never a hand move.
  if p_stage = 'invalid' then
    perform app_private.fail('BAD_STAGE', '"Spam" etapi yo‘q: "Rad etildi"ni tanlang');
  end if;
  if p_stage::text = 'success' or l.stage::text = 'success' then
    perform app_private.fail('BAD_STAGE', '"Muvaffaqiyatli" etapni buyurtma natijasi belgilaydi');
  end if;
  if l.stage = 'confirmed' then
    -- Once the ROP approved the order, the lead follows the order only (logistics result).
    if exists (select 1 from public.orders where lead_id = p_lead and status::text in ('approved', 'handed', 'success', 'refused')) then
      perform app_private.fail('ORDER_LOCKED', 'Buyurtma tasdiqlangan: lid endi buyurtma natijasiga qarab o‘zgaradi');
    end if;
    if p_stage = 'confirmed' then
      perform app_private.fail('BAD_STAGE', 'Buyurtma allaqachon tasdiqlangan');
    end if;
    if u.role <> 'admin' then
      perform app_private.fail('FORBIDDEN', 'Tasdiqlangan buyurtmani faqat admin qaytara oladi');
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
      -- The reason comes from the admin's list (loss_reasons); the old lost_reason code follows it.
      if nullif(p ->> 'reason_id', '') is not null then
        select id, code into v_reason_id, v_reason_code from public.loss_reasons
        where id = (p ->> 'reason_id')::uuid and is_active;
        if v_reason_id is null then
          perform app_private.fail('REASON_REQUIRED', 'Rad etish sababini tanlang');
        end if;
        v_reason := coalesce(v_reason_code, 'other');
      else
        v_reason := nullif(p ->> 'reason', '')::public.lost_reason;
        if v_reason is null or v_reason not in ('expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other') then
          perform app_private.fail('REASON_REQUIRED', 'Rad etish sababini tanlang');
        end if;
        select id, code into v_reason_id, v_reason_code from public.loss_reasons where code = v_reason;
      end if;
      if v_reason_code = 'other' and v_note is null then
        perform app_private.fail('NOTE_REQUIRED', '"Boshqa" sabab uchun izoh yozing');
      end if;
    when 'invalid' then
      v_reason := coalesce(nullif(p ->> 'reason', '')::public.lost_reason, 'wrong_number');
      if v_reason not in ('wrong_number', 'duplicate') then
        perform app_private.fail('REASON_REQUIRED', 'Sababni tanlang: noto‘g‘ri raqam yoki dubl');
      end if;
    when 'confirmed' then
      v_total := nullif(p #>> '{order,total}', '')::bigint;
      if v_total is null or v_total <= 0 then
        perform app_private.fail('TOTAL_REQUIRED', 'Buyurtma summasini yozing');
      end if;
      if jsonb_typeof(p #> '{order,items}') is distinct from 'array' or jsonb_array_length(p #> '{order,items}') = 0 then
        perform app_private.fail('ITEMS_REQUIRED', 'Kamida bitta mahsulot tanlang');
      end if;
      v_course := nullif(p #>> '{order,course_days}', '')::int;
      if v_course is null or v_course not between 1 and 365 then
        perform app_private.fail('COURSE_REQUIRED', 'Kurs kunlarini yozing (1–365)');
      end if;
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
    insert into public.orders (lead_id, total, course_days, address, delivery_date, note, created_by)
    values (p_lead, v_total, v_course, nullif(trim(coalesce(p #>> '{order,address}', '')), ''),
      nullif(p #>> '{order,delivery_date}', '')::date, nullif(trim(coalesce(p #>> '{order,note}', '')), ''), u.id)
    returning id into v_order;
    for v_item in select * from jsonb_array_elements(p #> '{order,items}') loop
      if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid) then
        perform app_private.fail('BAD_PRODUCT', 'Mahsulot topilmadi');
      end if;
      insert into public.order_items (order_id, product_id, qty)
      values (v_order, (v_item ->> 'product_id')::uuid, coalesce((v_item ->> 'qty')::int, 1))
      on conflict (order_id, product_id) do update set qty = public.order_items.qty + excluded.qty;
    end loop;
    if nullif(trim(coalesce(p #>> '{order,address}', '')), '') is not null then
      update public.customers set address = trim(p #>> '{order,address}') where id = l.customer_id;
    end if;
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
    loss_reason_id = v_reason_id,
    buy_later_on = case when p_stage = 'almost' then (v_due at time zone 'Asia/Tashkent')::date end,
    lost_note = case when p_stage in ('refused', 'invalid') then v_note end
  where id = p_lead;

  perform app_private.event(p_lead, u.id, case when p_stage = 'confirmed' then 'order' else 'stage' end::public.event_kind,
    l.stage, p_stage, v_note,
    jsonb_strip_nulls(jsonb_build_object('due_at', v_due, 'reason', v_reason, 'reason_id', v_reason_id, 'attempt', case when p_stage = 'no_answer' then v_attempts end,
      'total', v_total, 'order_id', v_order, 'course_days', v_course)));

  return jsonb_build_object('id', p_lead, 'stage', p_stage, 'attempts', v_attempts, 'due_at', v_due,
    'suggest_close', p_stage = 'no_answer' and v_attempts >= v_max);
end
$$;

create or replace view public.v_leads with (security_invoker = true) as
select
  l.id, l.stage, l.attempts, l.lost_reason, l.lost_note, l.note, l.is_repeat, l.owner_id,
  l.created_at, l.stage_changed_at, l.first_call_at, l.contacted_at, l.confirmed_at, l.closed_at, l.updated_at,
  l.stage in ('new', 'no_answer', 'consulting', 'callback', 'almost') as is_open,
  c.id as customer_id, c.full_name, c.phone_masked, c.phone_last4, c.region, c.address,
  l.product_id, p.name as product_name,
  l.source_id, s.name as source_name, s.kind as source_kind,
  t.id as next_task_id, t.kind as next_task_kind, t.due_at as next_due,
  o.id as order_id, o.total as order_total,
  c.phone_e164, ow.full_name as owner_name, l.assigned_at,
  l.room_id, r.name as room_name, l.pipeline, l.stage_version,
  l.loss_reason_id, lr.name as loss_reason_name
from public.leads l
join public.customers c on c.id = l.customer_id
join public.sources s on s.id = l.source_id
left join public.products p on p.id = l.product_id
left join public.users ow on ow.id = l.owner_id
left join public.rooms r on r.id = l.room_id
left join public.loss_reasons lr on lr.id = l.loss_reason_id
left join lateral (
  select id, kind, due_at from public.tasks
  where lead_id = l.id and done_at is null and canceled_at is null
  order by due_at limit 1
) t on true
left join public.orders o on o.lead_id = l.id and o.status <> 'canceled';


drop function public.order_list();
-- One list for every role (can_see_order); p_lead: the order of one lead (lead card).
-- shortcut: newest 500 orders, no paging; add paging when a role sees more.
create function public.order_list(p_lead uuid default null)
returns table (
  id uuid, lead_id uuid, status text, total bigint, course_days int, created_at timestamptz,
  operator_name text, room_name text, courier_name text,
  full_name text, phone text, region text, address text, items text,
  approved_at timestamptz, approved_by_name text, handed_at timestamptz, handed_by_name text,
  closed_at timestamptz, closed_by_name text, refuse_reason text
)
language sql stable security definer set search_path = '' as $$
  select o.id, o.lead_id, o.status::text, o.total, o.course_days, o.confirmed_at,
    op.full_name, r.name, cu.full_name,
    case when s.show then c.full_name end,
    case when s.show then c.phone_e164 end,
    case when s.show then c.region end,
    case when s.show then coalesce(o.address, c.address) end,
    (select string_agg(p.name || ' × ' || i.qty, ', ' order by p.sort)
       from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id),
    o.approved_at, ua.full_name, o.handed_at, uh.full_name, o.closed_at, uc.full_name, o.refuse_reason
  from public.orders o
  join public.leads l on l.id = o.lead_id
  join public.customers c on c.id = l.customer_id
  left join public.users op on op.id = o.created_by
  left join public.rooms r on r.id = l.room_id
  left join public.users cu on cu.id = o.courier_id
  left join public.users ua on ua.id = o.approved_by
  left join public.users uh on uh.id = o.handed_by
  left join public.users uc on uc.id = o.closed_by
  cross join (select coalesce(public.current_app_role()::text, '') <> 'accountant' as show) s
  where (p_lead is null or o.lead_id = p_lead) and public.can_see_order(o.id) and o.status::text <> 'canceled'
  order by o.confirmed_at desc
  limit 500
$$;
revoke execute on function public.order_list(uuid) from public, anon;
grant execute on function public.order_list(uuid) to authenticated;

-- Couriers for the logistics picker.
create or replace function public.courier_list() returns table (id uuid, full_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if coalesce(public.current_app_role()::text, '') not in ('logistics', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Faqat logistika uchun');
  end if;
  return query select u.id, u.full_name from public.users u
    where u.role::text = 'courier' and u.is_active order by u.full_name;
end $$;
revoke execute on function public.courier_list() from public, anon;
grant execute on function public.courier_list() to authenticated;

-- The order row, locked, for a status change; p_roles may press this step.
create or replace function app_private.order_for_change(p_order uuid, p_roles text[]) returns public.orders
language plpgsql set search_path = '' as $$
declare
  o public.orders;
begin
  if coalesce(public.current_app_role()::text, '') <> all (p_roles) then
    perform app_private.fail('FORBIDDEN', 'Bu holatni siz o‘zgartira olmaysiz');
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found or not public.can_see_order(p_order) then
    perform app_private.fail('NOT_FOUND', 'Buyurtma topilmadi');
  end if;
  return o;
end $$;

create or replace function public.order_approve(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  o public.orders := app_private.order_for_change(p_order, array['rop', 'admin']);
begin
  if o.status::text <> 'confirmed' then
    perform app_private.fail('BAD_STATUS', 'Buyurtma allaqachon tasdiqlangan');
  end if;
  update public.orders set status = 'approved', approved_at = now(), approved_by = u.id where id = p_order;
  perform app_private.event(o.lead_id, u.id, 'order', null, null, null, jsonb_build_object('order_status', 'approved', 'order_id', p_order));
end $$;

create or replace function public.order_hand(p_order uuid, p_courier uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  o public.orders := app_private.order_for_change(p_order, array['logistics', 'admin']);
  v_name text;
begin
  if o.status::text <> 'approved' then
    perform app_private.fail('BAD_STATUS', 'Kuryerga faqat tasdiqlangan buyurtma topshiriladi');
  end if;
  select full_name into v_name from public.users where id = p_courier and role::text = 'courier' and is_active;
  if v_name is null then
    perform app_private.fail('BAD_COURIER', 'Kuryerni tanlang');
  end if;
  update public.orders set status = 'handed', courier_id = p_courier, handed_at = now(), handed_by = u.id where id = p_order;
  perform app_private.event(o.lead_id, u.id, 'order', null, null, null,
    jsonb_build_object('order_status', 'handed', 'order_id', p_order, 'courier', v_name));
end $$;

create or replace function public.order_close(p_order uuid, p_result text, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  o public.orders := app_private.order_for_change(p_order, array['logistics', 'admin']);
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  l public.leads;
begin
  if p_result not in ('success', 'refused') then
    perform app_private.fail('BAD_INPUT', 'Natija: muvaffaqiyatli yoki rad etildi');
  end if;
  if o.status::text <> 'handed' then
    perform app_private.fail('BAD_STATUS', 'Avval buyurtmani kuryerga topshiring');
  end if;
  if p_result = 'refused' and v_reason is null then
    perform app_private.fail('REASON_REQUIRED', 'Rad etish sababini yozing');
  end if;
  if length(v_reason) > 500 then
    perform app_private.fail('BAD_INPUT', 'Sabab 500 belgidan oshmasin');
  end if;
  update public.orders set status = p_result::public.order_status, closed_at = now(), closed_by = u.id,
    refuse_reason = case when p_result = 'refused' then v_reason end
  where id = p_order;

  select * into l from public.leads where id = o.lead_id for update;
  update public.leads set
    stage = p_result::public.lead_stage,
    stage_version = stage_version + 1,
    stage_changed_at = now(),
    updated_at = now(),
    closed_at = now(),
    lost_reason = case when p_result = 'refused' then 'other'::public.lost_reason end,
    loss_reason_id = null,
    lost_note = case when p_result = 'refused' then v_reason end
  where id = o.lead_id;
  update public.tasks set canceled_at = now()
  where lead_id = o.lead_id and done_at is null and canceled_at is null;
  perform app_private.event(o.lead_id, u.id, 'stage', l.stage, p_result::public.lead_stage, v_reason,
    jsonb_build_object('order_status', p_result, 'order_id', p_order));
end $$;

revoke execute on function public.order_approve(uuid), public.order_hand(uuid, uuid), public.order_close(uuid, text, text) from public, anon;
grant execute on function public.order_approve(uuid), public.order_hand(uuid, uuid), public.order_close(uuid, text, text) to authenticated;
