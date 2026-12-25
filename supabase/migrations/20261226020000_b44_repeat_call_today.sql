-- B4.4 (docs/loyiha.md 18.4), decided by Muzaffar on 2026-12-25: a client with an open card who applies again through an
-- ad is called today. An open lead keeps one planned call (docs/loyiha.md 4), so a call planned for a later day moves to
-- now; a call already due today or late stays as it is, so a repeated request changes nothing.

create function app_private.call_today(p_lead uuid) returns void
language plpgsql set search_path = '' as $$
declare
  l public.leads;
  t public.tasks;
begin
  select * into t from public.tasks
  where lead_id = p_lead and kind <> 'other' and done_at is null and canceled_at is null
  order by due_at, id limit 1
  for update;
  if t.id is null then
    select * into strict l from public.leads where id = p_lead;
    insert into public.tasks (lead_id, kind, due_at, assignee_id)
    values (l.id, case when l.stage = 'new' then 'call' else 'callback' end::public.task_kind, now(), l.owner_id)
    returning * into t;
    perform app_private.event(p_lead, null, 'task_created', null, null, t.kind::text, jsonb_build_object('due_at', t.due_at));
  elsif t.due_at >= app_private.local_at(1, 0) then
    update public.tasks set due_at = now() where id = t.id;
    -- The same record as public.reschedule_task(), by the system.
    perform app_private.event(p_lead, null, 'task_created', null, null, 'Vazifa vaqti o‘zgardi',
      jsonb_build_object('due_at', now(), 'from', t.due_at, 'title', coalesce(t.title, t.kind::text)));
  end if;
end
$$;
revoke execute on function app_private.call_today(uuid) from public, anon, authenticated;

-- As in 20261226010000, plus call_today() after both "repeat" records and a softer lock of the open card.
create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid, p_pipeline text, p_hand_out boolean) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_name text := nullif(trim(coalesce(p ->> 'full_name', '')), '');
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_product uuid := nullif(p ->> 'product_id', '')::uuid;
  v_customer public.customers;
  v_open public.leads;
  v_lead uuid;
  v_repeat boolean := false;
  v_actor_role public.app_role;
  v_room uuid;
  v_owner uuid;
  v_mode text;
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
  -- A closed room gets nothing: its leads would be seen by the admin only.
  v_room := coalesce(v_room, (
    select s.room_id from public.sources s join public.rooms r on r.id = s.room_id and r.is_active where s.id = p_source
  ), app_private.default_room());

  select * into v_open from public.leads
  where customer_id = v_customer.id and pipeline = p_pipeline and app_private.is_open(stage)
  -- "no key": whoever moves a task holds it and then writes the lead's history (a key share of the lead); no deadlock.
  for no key update;
  if v_open.id is not null then
    if p_actor is not null and not public.can_see_lead(v_open.id) then
      perform app_private.fail('DUPLICATE', 'Bu raqam bo‘yicha ochiq karta bor. Mas’ulga murojaat qiling.');
    end if;
    -- The ad of another room: the operator who already works with the client sees the application on the open card and
    -- calls today. Nothing else of that card changes, and the answer does not say whose card it is.
    if p_actor is null and v_open.room_id is distinct from v_room then
      perform app_private.event(v_open.id, null, 'repeat', null, null, v_note,
        jsonb_build_object('source_id', p_source, 'product_id', v_product));
      perform app_private.call_today(v_open.id);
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
    -- An employee who types the number is already with the client.
    if p_actor is null then
      perform app_private.call_today(v_open.id);
    end if;
    update public.leads set updated_at = now(), product_id = coalesce(product_id, v_product) where id = v_open.id;
    return jsonb_build_object('id', v_open.id, 'duplicate', true, 'repeat', true);
  end if;

  -- Owner: the operator who typed it in. While the ROP has not chosen a way (and for Baza): the room's only active
  -- operator, else the ROP assigns by hand. Once chosen, hand_out() below decides.
  select lead_mode into v_mode from public.rooms where id = v_room;
  v_owner := case when v_actor_role = 'operator' then p_actor
    when v_mode is null or p_pipeline = 'baza' then app_private.single_operator(v_room) end;
  insert into public.leads (customer_id, product_id, source_id, owner_id, room_id, note, is_repeat, pipeline)
  values (v_customer.id, v_product, p_source, v_owner, v_room, v_note, v_repeat, p_pipeline)
  returning id into v_lead;

  insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
  values (v_lead, 'call', now(), v_owner, p_actor);

  perform app_private.event(v_lead, p_actor, 'created', null, 'new', v_note, jsonb_build_object('source_id', p_source));
  if p_hand_out and v_owner is null and p_pipeline = 'lidlar' then
    perform app_private.hand_out(v_room, array[v_lead]);
  end if;
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
end
$$;
