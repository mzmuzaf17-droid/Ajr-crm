-- U31 (docs/loyiha.md 15): order lines with their own hand-typed price, scripts by ailment, a place for a call summary.
-- 4.6 stays: prices are typed by the operator. The table of prices is still only a hint.

-- Price of the whole line (qty included). Orders made before this have only the total.
alter table public.order_items add column price bigint check (price > 0);

create or replace function public.change_stage(p_lead uuid, p_stage public.lead_stage, p jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads;
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_reason public.lost_reason;
  v_attempts int;
  v_task_kind public.task_kind;
  v_order uuid;
  v_total bigint;
  v_priced boolean := false;
  v_unpriced boolean := false;
  v_lines bigint;
  v_address text := nullif(trim(coalesce(p #>> '{order,address}', '')), '');
  v_home text;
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
      v_total := nullif(p #>> '{order,total}', '')::bigint;
      -- Lines with a hand-typed price: every line needs one, and the total is their sum.
      if jsonb_typeof(p #> '{order,items}') = 'array' then
        select count(nullif(i ->> 'price', '')) > 0,
               coalesce(bool_or(coalesce(nullif(i ->> 'price', '')::bigint, 0) <= 0), false),
               sum(nullif(i ->> 'price', '')::bigint)
          into v_priced, v_unpriced, v_lines
          from jsonb_array_elements(p #> '{order,items}') i;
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
    values (p_lead, v_total, v_address,
      nullif(p #>> '{order,delivery_date}', '')::date, nullif(trim(coalesce(p #>> '{order,note}', '')), ''), u.id)
    returning id into v_order;
    for v_item in select * from jsonb_array_elements(p #> '{order,items}') loop
      if not exists (select 1 from public.products where id = (v_item ->> 'product_id')::uuid) then
        perform app_private.fail('BAD_PRODUCT', 'Mahsulot topilmadi');
      end if;
      insert into public.order_items (order_id, product_id, qty, price)
      values (v_order, (v_item ->> 'product_id')::uuid, coalesce((v_item ->> 'qty')::int, 1), nullif(v_item ->> 'price', '')::bigint)
      on conflict (order_id, product_id) do update set
        qty = public.order_items.qty + excluded.qty, price = public.order_items.price + excluded.price;
    end loop;
    -- The card keeps region, district and street apart: an order address inside them changes only the street.
    if v_address is not null then
      select concat_ws(', ', region, district) || ', ' into v_home from public.customers where id = l.customer_id and district is not null;
      if v_home is null then
        update public.customers set address = v_address where id = l.customer_id;
      elsif starts_with(v_address, v_home) then
        update public.customers set address = nullif(trim(substr(v_address, length(v_home) + 1)), '') where id = l.customer_id;
      end if;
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

-- Short summary of a recorded call: {"rows": [["Muammosi", "…"], …]}. Written by the server only, when a summary service is connected.
-- It can hold health answers: shown on the card, never exported or logged (same rule as customer_profile).
alter table public.calls add column summary jsonb check (summary is null or jsonb_typeof(summary -> 'rows') = 'array');

-- "Kasallik skriptlari": what to say, what to ask. Written by the admin; the first five are samples.
create table public.sales_scripts (
  id uuid primary key default gen_random_uuid(),
  title text not null unique check (length(title) between 1 and 60),
  greeting text check (length(greeting) <= 1000),
  questions text[] not null default '{}' check (cardinality(questions) <= 10),
  explain text check (length(explain) <= 1000),
  objection text check (length(objection) <= 1000),
  sort int not null default 0,
  is_sample boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);
alter table public.sales_scripts enable row level security;
create policy sales_scripts_read on public.sales_scripts for select to authenticated
  using ((select public.current_app_role()) is not null);
revoke all on public.sales_scripts from public, anon, authenticated;
grant select on public.sales_scripts to authenticated;

-- p: {id?, title, greeting, questions: [..], explain, objection}. The whole script is replaced; it is no longer a sample.
create function public.admin_save_script(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_title text := nullif(btrim(coalesce(p ->> 'title', '')), '');
  v_greeting text := nullif(btrim(coalesce(p ->> 'greeting', '')), '');
  v_explain text := nullif(btrim(coalesce(p ->> 'explain', '')), '');
  v_objection text := nullif(btrim(coalesce(p ->> 'objection', '')), '');
  v_questions text[] := '{}';
begin
  if v_title is null or length(v_title) > 60 then
    perform app_private.fail('SCRIPT_TITLE', 'Kasallik nomini yozing (60 belgigacha)');
  end if;
  if jsonb_typeof(p -> 'questions') = 'array' then
    select coalesce(array_agg(btrim(q) order by n), '{}') into v_questions
      from jsonb_array_elements_text(p -> 'questions') with ordinality x(q, n) where btrim(q) <> '';
  end if;
  if greatest(length(v_greeting), length(v_explain), length(v_objection)) > 1000
     or exists (select 1 from unnest(v_questions) q where length(q) > 200) then
    perform app_private.fail('SCRIPT_LONG', 'Matn juda uzun: savol 200, qolgani 1000 belgigacha');
  end if;
  if cardinality(v_questions) > 10 then
    perform app_private.fail('SCRIPT_LONG', 'Ko‘pi bilan 10 ta savol');
  end if;
  if exists (select 1 from public.sales_scripts where lower(title) = lower(v_title) and id is distinct from v_id) then
    perform app_private.fail('SCRIPT_EXISTS', 'Bu nomdagi skript bor');
  end if;
  if v_id is null then
    insert into public.sales_scripts (title, greeting, questions, explain, objection, sort, updated_by)
    values (v_title, v_greeting, v_questions, v_explain, v_objection,
      (select coalesce(max(sort), 0) + 1 from public.sales_scripts), u.id)
    returning id into v_id;
  else
    update public.sales_scripts set title = v_title, greeting = v_greeting, questions = v_questions, explain = v_explain,
      objection = v_objection, is_sample = false, updated_at = now(), updated_by = u.id
    where id = v_id;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Skript topilmadi');
    end if;
  end if;
  return v_id;
end
$$;

create function public.admin_delete_script(p_script uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  delete from public.sales_scripts where id = p_script;
end
$$;
revoke execute on function public.admin_save_script(jsonb), public.admin_delete_script(uuid) from public, anon;
grant execute on function public.admin_save_script(jsonb), public.admin_delete_script(uuid) to authenticated;

-- Sample texts from the approved picture (marked "Namuna matn" on the card until the admin writes real ones).
-- {ism} becomes the client's first name with "opa" or "aka".
insert into public.sales_scripts (title, greeting, questions, explain, objection, sort, is_sample)
select t.title, 'Assalomu alaykum, {ism}. Men AJR’danman. Hozir gaplashish qulaymi?', t.questions,
  'Bu BAD, ovqatga qo‘shimcha. Shifokor bergan davolash o‘rnini bosmaydi, uni to‘xtatmang.',
  'Tushunaman. Bir kurs necha kunga yetishini hisoblab beraymi? Avval bitta olib ko‘rsangiz ham bo‘ladi.', t.sort, true
from (values
  (1, 'Qon bosimi', array['Bosimingiz odatda nechchi chiqadi?', 'Qachondan beri bezovta qiladi?', 'Shifokor nima buyurgan, hozir nima ichyapsiz?']),
  (2, 'Bo‘g‘im og‘rig‘i', array['Qaysi bo‘g‘im og‘riydi?', 'Ertalab qotib qoladimi?', 'Shifokor ko‘rganmi?']),
  (3, 'Uyqusizlik', array['Uxlab qolish qiyinmi yoki tez uyg‘onasizmi?', 'Kechqurun choy, kofe ichasizmi?', 'Qachondan beri shunday?']),
  (4, 'Qandli diabet', array['Oxirgi qand miqdori nechchi edi?', 'Insulin olasizmi?', 'Shifokor nazoratidamisiz?']),
  (5, 'Oshqozon', array['Og‘riq ovqatdan oldinmi, keyinmi?', 'Tekshiruvdan o‘tganmisiz?', 'Qaysi ovqat yoqmaydi?'])
) as t (sort, title, questions);
