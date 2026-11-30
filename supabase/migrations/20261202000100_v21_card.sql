-- v2.1 lead card (docs/loyiha.md 11, design docs/design/kartochka B2).

create or replace function app_private.is_open(p_stage public.lead_stage) returns boolean
language sql immutable set search_path = '' as $$
  select p_stage in ('new', 'no_answer', 'consulting', 'callback', 'almost')
$$;

drop index public.leads_one_open_per_customer;
create unique index leads_one_open_per_customer on public.leads (customer_id)
  where stage in ('new', 'no_answer', 'consulting', 'callback', 'almost');

-- Who works the lead and since when.
alter table public.leads add column assigned_at timestamptz;
update public.leads set assigned_at = coalesce(first_call_at, created_at) where owner_id is not null;
create or replace function app_private.stamp_assigned() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.owner_id is distinct from (case when tg_op = 'INSERT' then null else old.owner_id end) then
    new.assigned_at := case when new.owner_id is null then null else now() end;
  end if;
  return new;
end
$$;
create trigger leads_assigned before insert or update of owner_id on public.leads
  for each row execute function app_private.stamp_assigned();

-- Important notes can be pinned to the top of the card.
alter table public.lead_events add column pinned_at timestamptz, add column pinned_by uuid references public.users (id);

-- The full phone number is shown everywhere (decision 2026-11-30, docs/loyiha.md 11.4); copying is logged.
grant select (phone_e164) on public.customers to authenticated;

-- Client questionnaire for BAD (docs/loyiha.md 11.7). Health answers: never exported or logged.
create table public.customer_profile (
  customer_id uuid primary key references public.customers (id) on delete cascade,
  for_whom text,
  age int check (age between 0 and 120),
  gender text check (gender in ('ayol', 'erkak')),
  problem text,
  since text,
  previous_product text,
  chronic text,
  pregnancy text,
  allergy text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);
alter table public.customer_profile enable row level security;
create policy customer_profile_read on public.customer_profile for select to authenticated using (
  exists (select 1 from public.leads l where l.customer_id = customer_profile.customer_id and public.can_see_lead(l.id))
);
grant select on public.customer_profile to authenticated;

-- The stage machine, v2.1 (docs/loyiha.md 11.2). p: {note, due_at, reason, order: {total, address, delivery_date, note, items: [{product_id, qty}]}}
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

-- p: {for_whom, age, gender, problem, since, previous_product, chronic, pregnancy, allergy} — keys present are saved.
create or replace function public.save_customer_profile(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  f text;
begin
  insert into public.customer_profile (customer_id) values (l.customer_id) on conflict do nothing;
  foreach f in array array['for_whom', 'problem', 'since', 'previous_product', 'chronic', 'pregnancy', 'allergy'] loop
    if p ? f then
      execute format('update public.customer_profile set %I = $1 where customer_id = $2', f)
      using left(nullif(trim(coalesce(p ->> f, '')), ''), 300), l.customer_id;
    end if;
  end loop;
  if p ? 'age' then
    update public.customer_profile set age = nullif(p ->> 'age', '')::int where customer_id = l.customer_id;
  end if;
  if p ? 'gender' then
    update public.customer_profile set gender = nullif(p ->> 'gender', '') where customer_id = l.customer_id;
  end if;
  update public.customer_profile set updated_at = now(), updated_by = u.id where customer_id = l.customer_id;
  perform app_private.event(l.id, u.id, 'edited', null, null, 'Mijoz anketasi yangilandi');
end
$$;

-- Pin / unpin a note (one pinned note per lead).
create or replace function public.pin_note(p_event bigint, p_pin boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  e public.lead_events;
begin
  select * into e from public.lead_events where id = p_event;
  if not found or e.kind <> 'note' or not public.can_see_lead(e.lead_id) then
    perform app_private.fail('NOT_FOUND', 'Izoh topilmadi');
  end if;
  update public.lead_events set pinned_at = null, pinned_by = null where lead_id = e.lead_id and pinned_at is not null;
  if p_pin then
    update public.lead_events set pinned_at = now(), pinned_by = u.id where id = p_event;
  end if;
end
$$;

-- "Raqam nusxalandi" in the lead history.
create or replace function public.log_phone_copy(p_lead uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if not public.can_see_lead(p_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  perform app_private.event(p_lead, u.id, 'phone_viewed', null, null, null, jsonb_build_object('copy', true));
end
$$;

revoke execute on function public.save_customer_profile(uuid, jsonb), public.pin_note(bigint, boolean), public.log_phone_copy(uuid) from public, anon;
grant execute on function public.save_customer_profile(uuid, jsonb), public.pin_note(bigint, boolean), public.log_phone_copy(uuid) to authenticated;
revoke execute on function app_private.stamp_assigned() from public, anon, authenticated;

-- Views: new columns at the end (create or replace keeps existing ones).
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
  c.phone_e164, ow.full_name as owner_name, l.assigned_at
from public.leads l
join public.customers c on c.id = l.customer_id
join public.sources s on s.id = l.source_id
left join public.products p on p.id = l.product_id
left join public.users ow on ow.id = l.owner_id
left join lateral (
  select id, kind, due_at from public.tasks
  where lead_id = l.id and done_at is null and canceled_at is null
  order by due_at limit 1
) t on true
left join public.orders o on o.lead_id = l.id and o.status = 'confirmed';

create or replace view public.v_lead_events with (security_invoker = true) as
select e.id, e.lead_id, e.kind, e.from_stage, e.to_stage, e.note, e.data, e.created_at, e.actor_id, u.full_name as actor_name,
  e.pinned_at, u.role as actor_role
from public.lead_events e
left join public.users u on u.id = e.actor_id;
