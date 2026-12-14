-- MVP steps 5–6 (docs/loyiha.md 17): 1-week repeat rule in the one intake function (manual, webhook, import);
-- no automatic assignment (a lead typed in by an operator is theirs, every other lead waits for the ROP).
-- Copies of the latest definitions (20261208000000 ingest, 20261207000000 import_leads) with the rule added.

create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid, p_pipeline text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_name text := nullif(trim(coalesce(p ->> 'full_name', '')), '');
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_product uuid := nullif(p ->> 'product_id', '')::uuid;
  v_customer public.customers;
  v_open public.leads;
  v_recent public.leads;
  v_lead uuid;
  v_repeat boolean := false;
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

  -- First-time concurrent requests may both see no row. The unique-key
  -- insert resolves that race; the existing customer lock serializes open-card lookup.
  insert into public.customers (full_name, phone_e164, region, address)
  values (coalesce(v_name, 'Ismsiz'), v_phone, nullif(trim(p ->> 'region'), ''), nullif(trim(p ->> 'address'), ''))
  on conflict (phone_e164) do nothing
  returning * into v_customer;
  if v_customer.id is null then
    select * into strict v_customer from public.customers where phone_e164 = v_phone for update;
    v_repeat := exists (select 1 from public.leads where customer_id = v_customer.id);
  end if;

  select role, room_id into v_actor_role, v_room from public.users where id = p_actor;
  v_room := coalesce(v_room, (select room_id from public.sources where id = p_source), app_private.default_room());

  select * into v_open from public.leads
  where customer_id = v_customer.id and pipeline = p_pipeline and app_private.is_open(stage)
  for update;
  if v_open.id is not null then
    if p_actor is not null and not public.can_see_lead(v_open.id) then
      perform app_private.fail('DUPLICATE', 'Bu raqam bo‘yicha ochiq karta bor. Mas’ulga murojaat qiling.');
    end if;
    -- A different inbound room gets a generic duplicate result, without
    -- changing the other room's client, stage, product, or timeline.
    if p_actor is null and v_open.room_id is distinct from v_room then
      return jsonb_build_object('duplicate', true, 'repeat', true);
    end if;
    if p_pipeline = 'baza' and p ? 'previous_lead_id' then
      return jsonb_build_object('id', v_open.id, 'duplicate', true, 'repeat', true);
    end if;
  end if;

  if v_repeat then
    update public.customers set
      full_name = case when full_name = 'Ismsiz' and v_name is not null then v_name else full_name end,
      region = coalesce(region, nullif(trim(p ->> 'region'), '')),
      address = coalesce(address, nullif(trim(p ->> 'address'), ''))
    where id = v_customer.id;
  end if;

  if v_open.id is not null then
    perform app_private.event(v_open.id, p_actor, 'repeat', null, null, v_note,
      jsonb_build_object('source_id', p_source, 'product_id', v_product));
    update public.leads set updated_at = now(), last_applied_at = now(), product_id = coalesce(product_id, v_product)
    where id = v_open.id;
    return jsonb_build_object('id', v_open.id, 'duplicate', true, 'repeat', true);
  end if;

  -- 1-week rule (MVP plan): an application within 7 days of the phone's last application opens no new lead,
  -- even when that lead is closed; it is noted on it. Later applications open a new lead.
  if p_pipeline = 'lidlar' then
    select * into v_recent from public.leads
    where customer_id = v_customer.id and pipeline = 'lidlar' and last_applied_at > now() - interval '7 days'
    order by last_applied_at desc limit 1
    for update;
    if v_recent.id is not null then
      if p_actor is not null and not public.can_see_lead(v_recent.id) then
        perform app_private.fail('DUPLICATE', 'Bu raqamdan shu hafta ariza kelgan. Mas’ulga murojaat qiling.');
      end if;
      if p_actor is null and v_recent.room_id is distinct from v_room then
        return jsonb_build_object('duplicate', true, 'repeat', true);
      end if;
      perform app_private.event(v_recent.id, p_actor, 'repeat', null, null, v_note,
        jsonb_build_object('source_id', p_source, 'product_id', v_product));
      update public.leads set updated_at = now(), last_applied_at = now() where id = v_recent.id;
      return jsonb_build_object('id', v_recent.id, 'duplicate', true, 'repeat', true);
    end if;
  end if;

  -- Owner: the operator who typed it in; otherwise the ROP assigns by hand (MVP rule: no automatic assignment).
  v_owner := case when v_actor_role = 'operator' then p_actor end;
  insert into public.leads (customer_id, product_id, source_id, owner_id, room_id, note, is_repeat, pipeline)
  values (v_customer.id, v_product, p_source, v_owner, v_room, v_note, v_repeat, p_pipeline)
  returning id into v_lead;

  insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
  values (v_lead, 'call', now(), v_owner, p_actor);

  perform app_private.event(v_lead, p_actor, 'created', null, 'new', v_note, jsonb_build_object('source_id', p_source));
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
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
      -- Applied within the last week (closed lead): noted on that lead by ingest, not a new lead.
      if (v_res ->> 'duplicate')::boolean then
        v_dups := v_dups + 1;
        continue;
      end if;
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
