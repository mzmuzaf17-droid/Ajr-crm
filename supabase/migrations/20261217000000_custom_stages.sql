-- B2: the admin adds open funnel stages. They are new lead_stage enum values ('s_xxxxxx') that work
-- like "Qayta aloqa" (date + call task). The closing stages (order, success, refused) stay fixed:
-- orders, pay and reports hang on them.
-- shortcut: an added stage is never deleted (enum values stay), only switched off when no open lead is in it.

alter table public.funnel_stages drop constraint funnel_stages_code_check;
alter table public.funnel_stages add constraint funnel_stages_code_check check (
  code in ('new', 'callback', 'no_answer', 'consulting', 'almost', 'confirmed', 'success', 'refused', 'invalid')
  or code ~ '^s_[a-z0-9]{6}$');

-- Open = every stage except the closing ones (added stages are open).
create or replace function app_private.is_open(p_stage public.lead_stage) returns boolean
language sql immutable set search_path = '' as $$
  select p_stage::text not in ('confirmed', 'success', 'refused', 'invalid')
$$;

create or replace function public.admin_add_stage(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_name text := btrim(coalesce(p_name, ''));
  v_code text := 's_' || substr(md5(gen_random_uuid()::text), 1, 6);
  v_sort int;
begin
  if length(v_name) not between 1 and 60 then
    perform app_private.fail('BAD_NAME', 'Bosqich nomini yozing (60 belgigacha)');
  end if;
  if exists (select 1 from public.funnel_stages where lower(name) = lower(v_name)) then
    perform app_private.fail('BAD_NAME', 'Bunday bosqich bor');
  end if;
  -- Usable after this transaction commits (Postgres rule for new enum values).
  execute format('alter type public.lead_stage add value %L before %L', v_code, 'confirmed');
  -- Right before "Buyurtma": the closing stages keep their places after it.
  select sort into v_sort from public.funnel_stages where code = 'confirmed';
  update public.funnel_stages set sort = sort + 1 where sort >= v_sort;
  insert into public.funnel_stages (code, name, sort, kind) values (v_code, v_name, v_sort, 'open');
  return v_code;
end $$;

create or replace function public.admin_set_stage_active(p_code text, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  if p_code !~ '^s_[a-z0-9]{6}$' then
    perform app_private.fail('BAD_STAGE', 'Asosiy bosqichni o‘chirib bo‘lmaydi');
  end if;
  if not p_active and exists (select 1 from public.leads where stage::text = p_code) then
    perform app_private.fail('BAD_STAGE', 'Bu bosqichda ochiq lid bor: avval ularni boshqa bosqichga o‘tkazing');
  end if;
  update public.funnel_stages set is_active = p_active where code = p_code;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bosqich topilmadi');
  end if;
end $$;

revoke execute on function public.admin_add_stage(text), public.admin_set_stage_active(text, boolean) from public, anon;
grant execute on function public.admin_add_stage(text), public.admin_set_stage_active(text, boolean) to authenticated;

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
  v_custom boolean := p_stage::text like 's\_%';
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
      -- An admin-added stage (B2) works like "Qayta aloqa": a date and a call task.
      if v_custom then
        if v_due is null then
          perform app_private.fail('DUE_REQUIRED', 'Qayta qo‘ng‘iroq vaqtini tanlang');
        end if;
        v_task_kind := 'callback';
      end if;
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
    contacted_at = case when v_custom or p_stage in ('consulting', 'callback', 'almost', 'confirmed', 'refused') then coalesce(contacted_at, now()) else contacted_at end,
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
  l.stage::text not in ('confirmed', 'success', 'refused', 'invalid') as is_open,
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
