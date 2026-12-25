-- B4.5 (docs/loyiha.md 18.5), decided by Muzaffar on 2026-12-25: a number whose last card was closed as Spam applies again.
-- A new lead opens as usual, with a note that says it was Spam, and goes to an operator who has not had this client.

-- The client's last card before this one, Lidlar and Baza together, if it was closed as Spam. The last one is the one
-- closed last; an open card means the client is being worked with now. A row that came closed from Excel has the date of the
-- file, not of the import.
-- "rows 1": otherwise Postgres expects 1000 rows and spam_operators reads every Spam card instead of this client's.
create function app_private.spam_before(p_lead uuid)
returns table (customer_id uuid, room_id uuid, owner_id uuid, reason public.lost_reason, closed_at timestamptz)
language sql stable rows 1 set search_path = '' as $$
  select x.customer_id, x.room_id, x.owner_id, x.lost_reason, x.ended_at from (
    select o.*, case when app_private.is_open(o.stage) then 'infinity'
      when o.lost_note = 'Excel import' then o.created_at else coalesce(o.closed_at, o.stage_changed_at) end as ended_at
    from public.leads l join public.leads o on o.customer_id = l.customer_id and o.id <> l.id
    where l.id = p_lead and l.is_repeat
    order by ended_at desc, o.created_at desc limit 1
  ) x where x.stage = 'invalid'
$$;

create function app_private.spam_note(p_lead uuid) returns text
language sql stable set search_path = '' as $$
  select format('Oldin Spam bo‘lgan: %s (%s)', case s.reason when 'duplicate' then 'dubl' else 'noto‘g‘ri raqam' end,
    concat_ws(', ', to_char(s.closed_at at time zone 'Asia/Tashkent', 'DD.MM.YYYY'),
      -- Whose card it was helps the ROP choose; a card of another room stays closed to this one.
      (select u.full_name from public.users u join public.leads l on l.id = p_lead and l.room_id = s.room_id where u.id = s.owner_id)))
  from app_private.spam_before(p_lead) s
$$;

-- Everybody who has already had this client as Spam; empty when the last card was not Spam.
create function app_private.spam_operators(p_lead uuid) returns uuid[]
language sql stable set search_path = '' as $$
  select coalesce(array_agg(distinct o.owner_id) filter (where o.owner_id is not null), '{}')
  from app_private.spam_before(p_lead) s
  join public.leads o on o.customer_id = s.customer_id and o.stage = 'invalid' and o.id <> p_lead
$$;
revoke execute on function app_private.spam_before(uuid), app_private.spam_note(uuid), app_private.spam_operators(uuid)
  from public, anon, authenticated;

-- As in 20261226000000, plus v_had: a lead that was Spam before skips the operators who have had it.
create or replace function app_private.hand_out(p_room uuid, p_leads uuid[] default '{}') returns int
language plpgsql set search_path = '' as $$
declare
  r public.rooms;
  ids uuid[];
  names text[];
  loads int[];
  sinces timestamptz[];
  earned boolean[];
  n int := 0;
  v_lead uuid;
  k int;
  v_had uuid[];
begin
  select * into r from public.rooms where id = p_room for no key update;
  if r.lead_mode is null or r.lead_mode = 'manual' then
    return 0;
  end if;
  -- An operator who is being closed or moved to another room right now gets nothing: wait for that, then look.
  perform 1 from public.users where room_id = p_room and role = 'operator' for share;
  -- In turn order: with equal loads the first of the list is next.
  select array_agg(t.user_id order by t.turn), array_agg(t.name order by t.turn), array_agg(t.since order by t.turn),
    array_agg(case when r.lead_mode = 'auto' then t.today else t.given end order by t.turn),
    array_agg(r.lead_mode = 'quota' and t.given >= r.quota_leads order by t.turn)
    into ids, names, sinces, loads, earned
    from app_private.lead_turns(p_room) t where t.ready;
  if ids is null then
    return 0;
  end if;

  for v_lead in
    select l.id from public.leads l
    where l.room_id = p_room and l.owner_id is null and l.pipeline = 'lidlar' and app_private.is_open(l.stage)
      and (l.received_at >= r.lead_mode_at or l.id = any(p_leads))
    order by l.created_at, l.id
    for no key update skip locked
  loop
    -- Spam before: for somebody new. It waits for one to have a turn, unless everybody in the room has had this client.
    v_had := app_private.spam_operators(v_lead);
    if v_had <> '{}' and not exists (select 1 from public.users u
                   where u.room_id = p_room and u.role = 'operator' and u.is_active and u.id <> all(v_had)) then
      v_had := '{}';
    end if;
    select i into k from generate_subscripts(ids, 1) i
    where (r.lead_mode = 'auto' or earned[i] or loads[i] < r.quota_leads) and ids[i] <> all(v_had)
    order by case when earned[i] then 0 else loads[i] end, i limit 1;
    continue when k is null and v_had <> '{}';
    exit when k is null;

    if earned[k] or sinces[k] > now() then
      -- The next N leads begin (or a transaction that started earlier got its turn later: keep its lead in the count).
      insert into app_private.lead_portions (user_id, started_at) values (ids[k], now())
      on conflict (user_id) do update set started_at = excluded.started_at;
      loads[k] := case when earned[k] then 0 else loads[k] end;
      sinces[k] := now();
      earned[k] := false;
    end if;
    loads[k] := loads[k] + 1;

    perform app_private.event(v_lead, null, 'assigned', null, null, names[k], jsonb_build_object('to', ids[k], 'reason',
      case when r.lead_mode = 'auto' then 'Avtomatik taqsimlandi' else 'Samaradorlik bo‘yicha taqsimlandi' end));
    update public.leads set owner_id = ids[k], updated_at = now() where id = v_lead;
    update public.tasks set assignee_id = ids[k] where lead_id = v_lead and done_at is null and canceled_at is null;
    n := n + 1;
  end loop;
  return n;
end
$$;

-- As in 20261226020000, plus the note after the "created" record.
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
  v_spam text;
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
  if v_repeat and p_pipeline = 'lidlar' then
    v_spam := app_private.spam_note(v_lead);
    if v_spam is not null then
      perform app_private.event(v_lead, null, 'note', null, null, v_spam);
    end if;
  end if;
  if p_hand_out and v_owner is null and p_pipeline = 'lidlar' then
    perform app_private.hand_out(v_room, array[v_lead]);
  end if;
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
end
$$;
