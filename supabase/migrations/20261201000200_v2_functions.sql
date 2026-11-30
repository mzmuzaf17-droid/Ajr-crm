-- v2 business rules (docs/loyiha.md 4-6). One function call = one transaction.
-- Errors are raised as 'CODE: matn' (Uzbek text shown on screen as is).

-- ---------------------------------------------------------------- helpers (server only)
create or replace function app_private.fail(p_code text, p_msg text) returns void
language plpgsql as $$
begin
  raise exception '%: %', p_code, p_msg;
end
$$;

create or replace function app_private.setting(p_key text) returns jsonb
language sql stable set search_path = '' as $$
  select value from public.settings where key = p_key
$$;

-- The calling user (active) or an AUTH error.
create or replace function app_private.require_user() returns public.users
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

-- Local (Asia/Tashkent) day + p_days at p_hour:00 as an instant.
create or replace function app_private.local_at(p_days int, p_hour int) returns timestamptz
language sql stable set search_path = '' as $$
  select ((date_trunc('day', now() at time zone 'Asia/Tashkent') + make_interval(days => p_days, hours => p_hour)) at time zone 'Asia/Tashkent')
$$;

create or replace function app_private.normalize_phone(p_raw text) returns text
language sql immutable set search_path = '' as $$
  select case
    when length(d) = 12 and left(d, 3) = '998' then '+' || d
    when length(d) = 9 then '+998' || d
    when length(d) = 13 and left(d, 4) = '0998' then '+' || substr(d, 2)
  end
  from (select regexp_replace(coalesce(p_raw, ''), '\D', '', 'g') as d) x
$$;

create or replace function app_private.event(
  p_lead uuid, p_actor uuid, p_kind public.event_kind,
  p_from public.lead_stage default null, p_to public.lead_stage default null,
  p_note text default null, p_data jsonb default null
) returns void language sql set search_path = '' as $$
  insert into public.lead_events (lead_id, actor_id, kind, from_stage, to_stage, note, data)
  values (p_lead, p_actor, p_kind, p_from, p_to, p_note, p_data)
$$;

create or replace function app_private.is_open(p_stage public.lead_stage) returns boolean
language sql immutable set search_path = '' as $$
  select p_stage in ('new', 'no_answer', 'talked', 'thinking')
$$;

-- Lead row for a change by the caller (locked), or NOT_FOUND.
create or replace function app_private.lead_for_change(p_lead uuid) returns public.leads
language plpgsql set search_path = '' as $$
declare
  l public.leads;
begin
  select * into l from public.leads where id = p_lead for update;
  if not found or not public.can_see_lead(p_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  return l;
end
$$;

-- Due time of the next "Ko'tarmadi" retry after attempt number p_attempt: +1h, +3h, then tomorrow 10:00.
create or replace function public.next_retry_at(p_attempt int) returns timestamptz
language sql stable set search_path = '' as $$
  select case
    when p_attempt >= 1 and p_attempt <= jsonb_array_length(app_private.setting('retry_minutes'))
      then now() + make_interval(mins => (app_private.setting('retry_minutes') ->> (p_attempt - 1))::int)
    else app_private.local_at(1, (app_private.setting('retry_next_day_hour') #>> '{}')::int)
  end
$$;

-- Lead intake shared by manual entry and webhooks. Returns {id, duplicate, repeat}.
create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_name text := nullif(trim(coalesce(p ->> 'full_name', '')), '');
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_product uuid := nullif(p ->> 'product_id', '')::uuid;
  v_customer public.customers;
  v_open uuid;
  v_lead uuid;
  v_repeat boolean;
  v_actor_role public.app_role;
begin
  if v_phone is null then
    perform app_private.fail('BAD_PHONE', 'Telefon raqami noto‘g‘ri. Masalan: +998 90 123 45 67');
  end if;
  if v_product is null and nullif(trim(coalesce(p ->> 'product', '')), '') is not null then
    select id into v_product from public.products
    where is_active and lower(name) like '%' || lower(trim(p ->> 'product')) || '%'
    order by sort limit 1;
  end if;
  if v_product is not null and not exists (select 1 from public.products where id = v_product) then
    perform app_private.fail('BAD_PRODUCT', 'Mahsulot topilmadi');
  end if;
  if not exists (select 1 from public.sources where id = p_source and is_active) then
    perform app_private.fail('BAD_SOURCE', 'Manba topilmadi yoki o‘chirilgan');
  end if;

  select * into v_customer from public.customers where phone_e164 = v_phone for update;
  if not found then
    insert into public.customers (full_name, phone_e164, region, address)
    values (coalesce(v_name, 'Ismsiz'), v_phone, nullif(trim(p ->> 'region'), ''), nullif(trim(p ->> 'address'), ''))
    returning * into v_customer;
    v_repeat := false;
  else
    v_repeat := exists (select 1 from public.leads where customer_id = v_customer.id);
    update public.customers set
      full_name = case when full_name = 'Ismsiz' and v_name is not null then v_name else full_name end,
      region = coalesce(region, nullif(trim(p ->> 'region'), '')),
      address = coalesce(address, nullif(trim(p ->> 'address'), ''))
    where id = v_customer.id;
  end if;

  select id into v_open from public.leads where customer_id = v_customer.id and app_private.is_open(stage);
  if v_open is not null then
    perform app_private.event(v_open, p_actor, 'repeat', null, null, v_note,
      jsonb_build_object('source_id', p_source, 'product_id', v_product));
    update public.leads set updated_at = now(), product_id = coalesce(product_id, v_product) where id = v_open;
    return jsonb_build_object('id', v_open, 'duplicate', true, 'repeat', true);
  end if;

  select role into v_actor_role from public.users where id = p_actor;
  insert into public.leads (customer_id, product_id, source_id, owner_id, note, is_repeat)
  values (v_customer.id, v_product, p_source, case when v_actor_role = 'operator' then p_actor end, v_note, v_repeat)
  returning id into v_lead;

  insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
  values (v_lead, 'call', now(), case when v_actor_role = 'operator' then p_actor end, p_actor);

  perform app_private.event(v_lead, p_actor, 'created', null, 'new', v_note, jsonb_build_object('source_id', p_source));
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
end
$$;

-- ---------------------------------------------------------------- user-facing functions
create or replace function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', id, 'login', login, 'full_name', full_name, 'role', role,
    'must_change_password', must_change_password)
  from public.users where id = auth.uid() and is_active
$$;

-- "+ Yangi lid" (docs/loyiha.md 6.1). p: {full_name, phone, product_id, region, address, note, source_id?}
create or replace function public.create_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_source uuid := coalesce(nullif(p ->> 'source_id', '')::uuid, '00000000-0000-4000-8000-000000000500');
begin
  if nullif(trim(coalesce(p ->> 'full_name', '')), '') is null then
    perform app_private.fail('NAME_REQUIRED', 'Mijoz ismini yozing');
  end if;
  return app_private.ingest(v_source, p, u.id);
end
$$;

-- Webhook intake (C8). Server only: called with the service connection after the secret is checked.
create or replace function public.ingest_lead(p_public_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_source uuid;
begin
  select id into v_source from public.sources where public_key = p_public_key and is_active and kind <> 'manual';
  if v_source is null then
    perform app_private.fail('BAD_SOURCE', 'Manba topilmadi yoki o‘chirilgan');
  end if;
  return app_private.ingest(v_source, p, null);
end
$$;

-- The stage machine (docs/loyiha.md 5). p: {note, due_at, reason, order: {total, address, delivery_date, note, items: [{product_id, qty}]}}
create or replace function public.change_stage(p_lead uuid, p_stage public.lead_stage, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_reason public.lost_reason;
  v_attempts int := l.attempts;
  v_task_kind public.task_kind;
  v_order uuid;
  v_total bigint;
  v_item jsonb;
  v_max int := coalesce((app_private.setting('max_attempts') #>> '{}')::int, 5);
begin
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
  end if;
  if p_stage = l.stage and p_stage in ('refused', 'invalid') then
    perform app_private.fail('BAD_STAGE', 'Lid allaqachon shu etapda');
  end if;
  if not app_private.is_open(l.stage) and app_private.is_open(p_stage)
     and exists (select 1 from public.leads where customer_id = l.customer_id and id <> l.id and app_private.is_open(stage)) then
    perform app_private.fail('DUPLICATE', 'Bu mijozning boshqa ochiq lidi bor');
  end if;

  -- What each stage needs
  case p_stage
    when 'no_answer' then
      v_attempts := l.attempts + 1;
      v_due := coalesce(v_due, public.next_retry_at(v_attempts));
      v_task_kind := 'retry';
    when 'talked' then
      if v_note is null then
        perform app_private.fail('NOTE_REQUIRED', 'Suhbat haqida qisqa izoh yozing');
      end if;
      if v_due is null then
        perform app_private.fail('DUE_REQUIRED', 'Keyingi qo‘ng‘iroq vaqtini tanlang');
      end if;
      v_task_kind := 'callback';
    when 'thinking' then
      if v_due is null then
        perform app_private.fail('DUE_REQUIRED', 'Qayta qo‘ng‘iroq vaqtini tanlang');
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
      v_total := nullif(p #>> '{order,total}', '')::bigint;
      if v_total is null or v_total <= 0 then
        perform app_private.fail('TOTAL_REQUIRED', 'Buyurtma summasini yozing');
      end if;
      if jsonb_typeof(p #> '{order,items}') is distinct from 'array' or jsonb_array_length(p #> '{order,items}') = 0 then
        perform app_private.fail('ITEMS_REQUIRED', 'Kamida bitta mahsulot tanlang');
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
    insert into public.orders (lead_id, total, address, delivery_date, note, created_by)
    values (p_lead, v_total, nullif(trim(coalesce(p #>> '{order,address}', '')), ''),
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
    attempts = v_attempts,
    stage_changed_at = now(),
    updated_at = now(),
    owner_id = coalesce(owner_id, case when u.role = 'operator' then u.id end),
    first_call_at = case when v_reason = 'duplicate' then first_call_at else coalesce(first_call_at, now()) end,
    contacted_at = case when p_stage in ('talked', 'thinking', 'confirmed', 'refused') then coalesce(contacted_at, now()) else contacted_at end,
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
$$;

create or replace function public.add_note(p_lead uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
begin
  if nullif(trim(coalesce(p_note, '')), '') is null then
    perform app_private.fail('NOTE_REQUIRED', 'Izoh bo‘sh');
  end if;
  perform app_private.event(l.id, u.id, 'note', null, null, left(trim(p_note), 2000));
  update public.leads set updated_at = now() where id = l.id;
end
$$;

-- Edit customer/lead fields. p: {full_name, region, address, product_id}
create or replace function public.update_lead(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
begin
  if p ? 'full_name' and nullif(trim(coalesce(p ->> 'full_name', '')), '') is null then
    perform app_private.fail('NAME_REQUIRED', 'Mijoz ismini yozing');
  end if;
  update public.customers set
    full_name = case when p ? 'full_name' then trim(p ->> 'full_name') else full_name end,
    region = case when p ? 'region' then nullif(trim(coalesce(p ->> 'region', '')), '') else region end,
    address = case when p ? 'address' then nullif(trim(coalesce(p ->> 'address', '')), '') else address end
  where id = l.customer_id;
  if p ? 'product_id' then
    update public.leads set product_id = nullif(p ->> 'product_id', '')::uuid, updated_at = now() where id = l.id;
  end if;
  perform app_private.event(l.id, u.id, 'edited', null, null, null, p - 'note');
end
$$;

-- Full phone number: only through here, and every view is written to the lead's history.
create or replace function public.get_full_phone(p_lead uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v text;
begin
  if not public.can_see_lead(p_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  select c.phone_e164 into v from public.leads l join public.customers c on c.id = l.customer_id where l.id = p_lead;
  perform app_private.event(p_lead, u.id, 'phone_viewed');
  return v;
end
$$;

-- Search by full phone number without revealing it: ids of visible leads with that number.
create or replace function public.find_leads_by_phone(p_phone text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id from public.leads l join public.customers c on c.id = l.customer_id
  where c.phone_e164 = app_private.normalize_phone(p_phone) and public.can_see_lead(l.id)
$$;

-- ---------------------------------------------------------------- tasks (docs/loyiha.md 4.3)
-- p: {lead_id?, title, due_at}
create or replace function public.create_task(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_title text := nullif(trim(coalesce(p ->> 'title', '')), '');
  v uuid;
begin
  if v_title is null then
    perform app_private.fail('TITLE_REQUIRED', 'Vazifa nomini yozing');
  end if;
  if v_due is null then
    perform app_private.fail('DUE_REQUIRED', 'Vazifa vaqtini tanlang');
  end if;
  if v_lead is not null and not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
  values (v_lead, 'other', left(v_title, 200), v_due, case when u.role = 'operator' then u.id end, u.id)
  returning id into v;
  if v_lead is not null then
    perform app_private.event(v_lead, u.id, 'task_created', null, null, v_title, jsonb_build_object('due_at', v_due));
  end if;
  return v;
end
$$;

create or replace function app_private.task_for_change(p_task uuid) returns public.tasks
language plpgsql set search_path = '' as $$
declare
  t public.tasks;
begin
  select * into t from public.tasks where id = p_task for update;
  if not found
     or (t.lead_id is not null and not public.can_see_lead(t.lead_id))
     or (t.lead_id is null and public.current_app_role() <> 'admin' and t.assignee_id is distinct from auth.uid() and t.assignee_id is not null) then
    perform app_private.fail('NOT_FOUND', 'Vazifa topilmadi');
  end if;
  if t.done_at is not null or t.canceled_at is not null then
    perform app_private.fail('TASK_CLOSED', 'Vazifa allaqachon yopilgan');
  end if;
  return t;
end
$$;

-- A call task of an open lead is closed by recording the call result (change_stage), so the lead never loses its next step.
create or replace function public.complete_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  t public.tasks := app_private.task_for_change(p_task);
begin
  if t.kind <> 'other' and exists (select 1 from public.leads where id = t.lead_id and app_private.is_open(stage)) then
    perform app_private.fail('NEED_RESULT', 'Avval qo‘ng‘iroq natijasini belgilang');
  end if;
  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  if t.lead_id is not null then
    perform app_private.event(t.lead_id, u.id, 'task_done', null, null, coalesce(t.title, t.kind::text));
  end if;
end
$$;

-- Drag between "Bugun" and "Keyingi": a new due time (never in the past).
create or replace function public.reschedule_task(p_task uuid, p_due timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  t public.tasks := app_private.task_for_change(p_task);
begin
  if p_due is null or p_due < now() - interval '1 minute' then
    perform app_private.fail('DUE_PAST', 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
  end if;
  update public.tasks set due_at = p_due where id = t.id;
  if t.lead_id is not null then
    perform app_private.event(t.lead_id, u.id, 'task_created', null, null, 'Vazifa vaqti o‘zgardi',
      jsonb_build_object('due_at', p_due, 'from', t.due_at));
  end if;
end
$$;

-- ---------------------------------------------------------------- operator pay (docs/loyiha.md 4.5)
-- 10 % of confirmed sales + 1 000 000 for every full 40 000 000.
create or replace function public.pay_calc(p_sales bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select greatest(coalesce(p_sales, 0), 0) as sales,
      (app_private.setting('pay_percent') #>> '{}')::numeric as pct,
      (app_private.setting('bonus_step') #>> '{}')::bigint as step,
      (app_private.setting('bonus_amount') #>> '{}')::bigint as bonus
  )
  select jsonb_build_object(
    'sales', sales,
    'percent', pct,
    'commission', floor(sales * pct / 100)::bigint,
    'bonus', (sales / step) * bonus,
    'total', floor(sales * pct / 100)::bigint + (sales / step) * bonus,
    'bonus_step', step,
    'bonus_amount', bonus,
    'to_next_bonus', step - (sales % step)
  ) from s
$$;

-- ---------------------------------------------------------------- admin (Sozlamalar)
create or replace function app_private.require_admin() returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if u.role <> 'admin' then
    perform app_private.fail('FORBIDDEN', 'Bu amal faqat admin uchun');
  end if;
  return u;
end
$$;

-- p: {id?, login, full_name, role, is_active}; p_hash: bcrypt hash (new user, or password reset).
create or replace function public.admin_save_user(p jsonb, p_hash text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v is null then
    if p_hash is null then
      perform app_private.fail('PASSWORD_REQUIRED', 'Yangi foydalanuvchi uchun parol yozing');
    end if;
    insert into public.users (login, full_name, role, must_change_password)
    values (lower(trim(p ->> 'login')), trim(p ->> 'full_name'), coalesce(nullif(p ->> 'role', ''), 'operator')::public.app_role, true)
    returning id into v;
    insert into app_private.credentials (user_id, password_hash) values (v, p_hash);
  else
    if v = u.id and (coalesce((p ->> 'is_active')::boolean, true) = false or coalesce(p ->> 'role', 'admin') <> 'admin') then
      perform app_private.fail('FORBIDDEN', 'O‘zingizni o‘chira yoki rolingizni o‘zgartira olmaysiz');
    end if;
    update public.users set
      login = lower(trim(p ->> 'login')), full_name = trim(p ->> 'full_name'),
      role = coalesce(nullif(p ->> 'role', ''), role::text)::public.app_role,
      is_active = coalesce((p ->> 'is_active')::boolean, is_active)
    where id = v;
    if p_hash is not null then
      insert into app_private.credentials (user_id, password_hash) values (v, p_hash)
      on conflict (user_id) do update set password_hash = excluded.password_hash, updated_at = now();
      update public.users set must_change_password = true where id = v;
    end if;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('LOGIN_TAKEN', 'Bu login band');
  return null;
end
$$;

-- p: {id?, name, price, is_active, sort}
create or replace function public.admin_save_product(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v is null then
    insert into public.products (name, price, is_active, sort)
    values (trim(p ->> 'name'), coalesce((p ->> 'price')::bigint, 0), coalesce((p ->> 'is_active')::boolean, true), coalesce((p ->> 'sort')::int, 0))
    returning id into v;
  else
    update public.products set name = trim(p ->> 'name'), price = coalesce((p ->> 'price')::bigint, price),
      is_active = coalesce((p ->> 'is_active')::boolean, is_active), sort = coalesce((p ->> 'sort')::int, sort)
    where id = v;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('NAME_TAKEN', 'Bunday mahsulot bor');
  return null;
end
$$;

-- p: {id?, name, kind, is_active}; for a new webhook source the app passes the generated key and the secret hash.
create or replace function public.admin_save_source(p jsonb, p_public_key text default null, p_secret_hash text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v is null then
    insert into public.sources (name, kind, public_key, secret_hash)
    values (trim(p ->> 'name'), (p ->> 'kind')::public.source_kind, p_public_key, p_secret_hash)
    returning id into v;
  else
    update public.sources set name = trim(p ->> 'name'), is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      secret_hash = coalesce(p_secret_hash, secret_hash)
    where id = v and kind <> 'manual';
  end if;
  return v;
end
$$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  if p_key not in ('pay_percent', 'bonus_step', 'bonus_amount', 'max_attempts') then
    perform app_private.fail('BAD_SETTING', 'Bunday sozlama yo‘q');
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <= 0 then
    perform app_private.fail('BAD_SETTING', 'Musbat son yozing');
  end if;
  update public.settings set value = p_value, updated_at = now() where key = p_key;
end
$$;

-- ---------------------------------------------------------------- login (server only, never granted)
create or replace function app_private.login_lookup(p_login text)
returns table (id uuid, password_hash text, is_active boolean, must_change_password boolean, role public.app_role)
language sql stable security definer set search_path = '' as $$
  select u.id, c.password_hash, u.is_active, u.must_change_password, u.role
  from public.users u join app_private.credentials c on c.user_id = u.id
  where u.login = lower(trim(p_login))
$$;

create or replace function app_private.set_password(p_user uuid, p_hash text) returns void
language sql security definer set search_path = '' as $$
  update app_private.credentials set password_hash = p_hash, updated_at = now() where user_id = p_user;
  update public.users set must_change_password = false where id = p_user;
$$;

-- ---------------------------------------------------------------- grants
revoke execute on all functions in schema app_private from public, anon, authenticated;
revoke execute on function
  public.next_retry_at(int), public.me(), public.create_lead(jsonb), public.ingest_lead(text, jsonb),
  public.change_stage(uuid, public.lead_stage, jsonb), public.add_note(uuid, text), public.update_lead(uuid, jsonb),
  public.get_full_phone(uuid), public.find_leads_by_phone(text), public.create_task(jsonb), public.complete_task(uuid),
  public.reschedule_task(uuid, timestamptz), public.pay_calc(bigint), public.admin_save_user(jsonb, text),
  public.admin_save_product(jsonb), public.admin_save_source(jsonb, text, text), public.admin_set_setting(text, jsonb)
from public, anon;
grant execute on function
  public.me(), public.create_lead(jsonb), public.change_stage(uuid, public.lead_stage, jsonb), public.add_note(uuid, text),
  public.update_lead(uuid, jsonb), public.get_full_phone(uuid), public.find_leads_by_phone(text), public.create_task(jsonb),
  public.complete_task(uuid), public.reschedule_task(uuid, timestamptz), public.pay_calc(bigint),
  public.admin_save_user(jsonb, text), public.admin_save_product(jsonb), public.admin_save_source(jsonb, text, text),
  public.admin_set_setting(text, jsonb)
to authenticated;
-- ingest_lead and next_retry_at: owner (service connection) only.
