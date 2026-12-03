-- Keep historic deals in Lidlar. Only explicit reactivation creates a Baza card.
alter table public.leads add column pipeline text not null default 'lidlar'
  check (pipeline in ('lidlar', 'baza'));
create unique index leads_one_open_per_pipeline on public.leads (customer_id, pipeline)
  where stage in ('new', 'no_answer', 'consulting', 'callback', 'almost');
drop index public.leads_one_open_per_customer;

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
  l.room_id, r.name as room_name, l.pipeline
from public.leads l
join public.customers c on c.id = l.customer_id
join public.sources s on s.id = l.source_id
left join public.products p on p.id = l.product_id
left join public.users ow on ow.id = l.owner_id
left join public.rooms r on r.id = l.room_id
left join lateral (
  select id, kind, due_at from public.tasks
  where lead_id = l.id and done_at is null and canceled_at is null
  order by due_at limit 1
) t on true
left join public.orders o on o.lead_id = l.id and o.status = 'confirmed';

create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid, p_pipeline text) returns jsonb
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
  v_room uuid;
  v_owner uuid;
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

  select id into v_open from public.leads where customer_id = v_customer.id and pipeline = p_pipeline and app_private.is_open(stage);
  if v_open is not null then
    if p_pipeline = 'baza' and not public.can_see_lead(v_open) then
      perform app_private.fail('DUPLICATE', 'Bu mijoz bo‘yicha Bazada ochiq karta bor');
    end if;
    if p_pipeline = 'baza' and p ? 'previous_lead_id' then
      return jsonb_build_object('id', v_open, 'duplicate', true, 'repeat', true);
    end if;
    perform app_private.event(v_open, p_actor, 'repeat', null, null, v_note,
      jsonb_build_object('source_id', p_source, 'product_id', v_product));
    update public.leads set updated_at = now(), product_id = coalesce(product_id, v_product) where id = v_open;
    return jsonb_build_object('id', v_open, 'duplicate', true, 'repeat', true);
  end if;

  -- Room: the actor's (manual entry) or the source's (webhook), else the default room.
  select role, room_id into v_actor_role, v_room from public.users where id = p_actor;
  v_room := coalesce(v_room, (select room_id from public.sources where id = p_source), app_private.default_room());
  -- Owner: the operator who typed it in; else the room's only active operator; else ROP assigns by hand.
  v_owner := case when v_actor_role = 'operator' then p_actor else app_private.single_operator(v_room) end;
  insert into public.leads (customer_id, product_id, source_id, owner_id, room_id, note, is_repeat, pipeline)
  values (v_customer.id, v_product, p_source, v_owner, v_room, v_note, v_repeat, p_pipeline)
  returning id into v_lead;

  insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
  values (v_lead, 'call', now(), v_owner, p_actor);

  perform app_private.event(v_lead, p_actor, 'created', null, 'new', v_note, jsonb_build_object('source_id', p_source));
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
end
$$;

-- Inbound, manual new leads and existing Excel import still enter Lidlar.
create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid) returns jsonb
language sql set search_path = '' as $$
  select app_private.ingest(p_source, p, p_actor, 'lidlar');
$$;
revoke execute on function app_private.ingest(uuid, jsonb, uuid, text) from public, anon, authenticated;

create or replace function public.create_baza_lead(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  old_id uuid := nullif(p ->> 'previous_lead_id', '')::uuid;
  old_card public.leads;
  source uuid := coalesce(nullif(p ->> 'source_id', '')::uuid, '00000000-0000-4000-8000-000000000500');
  payload jsonb := p;
begin
  if old_id is not null then
    -- Authorize the historical sale before reading the phone; no client-supplied customer id is trusted.
    select * into old_card from public.leads where id = old_id and stage = 'confirmed';
    if not found or not public.can_see_lead(old_id) then
      perform app_private.fail('NOT_FOUND', 'Oldingi buyurtma topilmadi');
    end if;
    select payload || jsonb_build_object('full_name', full_name, 'phone', phone_e164, 'product_id', old_card.product_id)
      into payload from public.customers where id = old_card.customer_id;
  end if;
  if nullif(trim(coalesce(payload ->> 'full_name', '')), '') is null then
    perform app_private.fail('NAME_REQUIRED', 'Mijoz ismini yozing');
  end if;
  return app_private.ingest(source, payload, u.id, 'baza');
end
$$;
revoke execute on function public.create_baza_lead(jsonb) from public, anon;
grant execute on function public.create_baza_lead(jsonb) to authenticated;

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

create or replace function public.import_leads(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  r jsonb;
  v_phone text;
  v_res jsonb;
  v_lead uuid;
  v_stage public.lead_stage;
  v_date date;
  v_created int := 0;
  v_dups int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_tomorrow timestamptz := ((now() at time zone 'Asia/Tashkent')::date + 1 + time '10:00') at time zone 'Asia/Tashkent';
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Import faqat ROP va admin uchun');
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 2000 then
    perform app_private.fail('BAD_INPUT', 'Faylda 1 tadan 2000 tagacha qator bo‘lsin');
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if nullif(trim(coalesce(r ->> 'full_name', '')), '') is null then
        perform app_private.fail('NAME_REQUIRED', 'Ism yozilmagan');
      end if;
      v_phone := app_private.normalize_phone(r ->> 'phone');
      if v_phone is null then
        perform app_private.fail('BAD_PHONE', 'Telefon noto‘g‘ri');
      end if;
      v_stage := coalesce(nullif(r ->> 'stage', '')::public.lead_stage, 'new');
      if v_stage = 'confirmed' then
        perform app_private.fail('BAD_STAGE', 'Zakazni importda qo‘yib bo‘lmaydi — summa kerak. Kartada kiriting');
      end if;
      v_date := nullif(r ->> 'date', '')::date;
      if v_date > (now() at time zone 'Asia/Tashkent')::date then
        perform app_private.fail('BAD_DATE', 'Sana kelajakda bo‘lmasin');
      end if;

      if exists (select 1 from public.leads l join public.customers c on c.id = l.customer_id
                 where c.phone_e164 = v_phone and l.pipeline = 'lidlar' and app_private.is_open(l.stage)) then
        v_dups := v_dups + 1;
        continue;
      end if;

      v_res := app_private.ingest('00000000-0000-4000-8000-000000000505', r - 'stage' - 'date' - 'row', u.id);
      v_lead := (v_res ->> 'id')::uuid;
      if v_date is not null then
        update public.leads set created_at = v_date::timestamp at time zone 'Asia/Tashkent' + interval '10 hours' where id = v_lead;
        update public.lead_events set created_at = v_date::timestamp at time zone 'Asia/Tashkent' + interval '10 hours'
        where lead_id = v_lead and kind = 'created';
      end if;
      if v_stage <> 'new' then
        perform public.change_stage(v_lead, v_stage, case
          when v_stage = 'refused' then jsonb_build_object('reason', 'other', 'note', 'Excel import')
          when v_stage in ('callback', 'almost') then jsonb_build_object('due_at', v_tomorrow, 'note', 'Excel import')
          else jsonb_build_object('note', 'Excel import') end);
      end if;
      v_created := v_created + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object('row', (r ->> 'row')::int, 'error', regexp_replace(sqlerrm, '^[A-Z_]+: ', ''));
    end;
  end loop;
  return jsonb_build_object('created', v_created, 'duplicates', v_dups, 'errors', v_errors);
end $$;

create or replace function public.log_call(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_call text := nullif(trim(coalesce(p ->> 'call_id', '')), '');
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_dir text := case when p ->> 'direction' = 'in' then 'in' else 'out' end;
  v_status text := coalesce(nullif(p ->> 'status', ''), 'answered');
  v_dur int := greatest(coalesce(nullif(p ->> 'duration', '')::numeric, 0), 0)::int;
  v_rec text := nullif(trim(coalesce(p ->> 'recording_url', '')), '');
  v_at timestamptz := coalesce(nullif(p ->> 'started_at', '')::timestamptz, now());
  op public.users;
  l public.leads;
  v_matches int;
  v_auto boolean := false;
  v_claims text := current_setting('request.jwt.claims', true);
begin
  if v_call is null then
    perform app_private.fail('BAD_INPUT', 'call_id kerak');
  end if;
  if v_status not in ('answered', 'no_answer', 'busy', 'failed') then
    perform app_private.fail('BAD_INPUT', 'status: answered, no_answer, busy yoki failed');
  end if;
  if v_rec is not null and (v_rec !~ '^https?://' or length(v_rec) > 1000) then
    v_rec := null;
  end if;
  if exists (select 1 from public.calls where call_id = v_call) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into op from public.users where sip_ext = nullif(p ->> 'ext', '') and is_active;
  if v_phone is not null then
    -- If the two open boards both match this extension, the PBX payload
    -- cannot identify the card. Keep the call log but don't change either board.
    select count(*) into v_matches
    from public.leads l2 join public.customers c on c.id = l2.customer_id
    where c.phone_e164 = v_phone and app_private.is_open(l2.stage)
      and ((l2.owner_id is not distinct from op.id) or not exists (
        select 1 from public.leads own
        where own.customer_id = c.id and app_private.is_open(own.stage) and own.owner_id = op.id
      ));
    if v_matches <= 1 then
      select l2.* into l from public.leads l2 join public.customers c on c.id = l2.customer_id
      where c.phone_e164 = v_phone
      order by app_private.is_open(l2.stage) desc, (l2.owner_id is not distinct from op.id) desc, l2.created_at desc
      limit 1;
    end if;
  end if;

  insert into public.calls (call_id, lead_id, user_id, phone_e164, direction, status, duration_sec, recording_url, started_at)
  values (v_call, l.id, op.id, v_phone, v_dir, v_status, v_dur, v_rec, v_at);

  if l.id is not null then
    perform app_private.event(l.id, op.id, 'call', null, null, null,
      jsonb_strip_nulls(jsonb_build_object('direction', v_dir, 'status', v_status, 'duration', v_dur, 'recording_url', v_rec)));

    -- Unanswered outgoing call → "Ko'tarmadi" (as the operator who called), unless they already marked it.
    if v_dir = 'out' and v_status in ('no_answer', 'busy') and op.id is not null and l.owner_id = op.id
       and l.stage in ('new', 'no_answer')
       and not exists (select 1 from public.lead_events where lead_id = l.id and kind = 'stage' and to_stage = 'no_answer'
                       and created_at > now() - interval '3 minutes') then
      begin
        perform set_config('request.jwt.claims', jsonb_build_object('sub', op.id)::text, true);
        perform public.change_stage(l.id, 'no_answer', jsonb_build_object('note', 'Avtomatik: telefoniya'));
        v_auto := true;
      exception when others then
        v_auto := false;
      end;
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'lead_id', l.id, 'auto_no_answer', v_auto);
end $$;
