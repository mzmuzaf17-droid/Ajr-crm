-- B4.4 (docs/loyiha.md 18.4): the ROP chooses how new leads of the room are given out — by hand, automatically, or by
-- result (N leads, then N more once orders written after them reach S so'm). An ad source can be bound to a room.
--
-- Nothing changes until a ROP chooses: lead_mode stays null and the old rule works (the only operator gets the lead,
-- several operators — by hand).

alter table public.rooms
  add column lead_mode text check (lead_mode in ('manual', 'auto', 'quota')),
  add column lead_mode_at timestamptz,
  add column quota_leads int not null default 4 check (quota_leads between 1 and 100),
  add column quota_sum bigint not null default 2500000 check (quota_sum between 1 and 100000000000);

-- When the lead really came to the CRM: an Excel import moves created_at back to the date in the file.
alter table public.leads add column received_at timestamptz not null default now();

-- When the operator's current N leads began. No row: since the way was chosen (rooms.lead_mode_at).
create table app_private.lead_portions (
  user_id uuid primary key references public.users (id),
  started_at timestamptz not null
);
alter table app_private.lead_portions enable row level security;
revoke all on app_private.lead_portions from public, anon, authenticated;

create index leads_owner_assigned_idx on public.leads (owner_id, assigned_at) where owner_id is not null;

-- Who gets the next lead of the room, and why. The panel shows the same numbers the rule uses.
-- Received = a new lead given to the operator for the first time and still theirs. Not counted: leads the operator typed
-- in, Baza cards, leads moved from a colleague. Sold = the operator's own confirmed orders, Lidlar and Baza together.
create function app_private.lead_turns(p_room uuid)
returns table (user_id uuid, name text, today int, given int, sold bigint, since timestamptz, ready boolean, turn int)
language sql stable set search_path = '' as $$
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
      where x.created_by = o.id and x.status = 'confirmed' and x.confirmed_at > o.since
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
$$;

-- Gives the waiting leads of the room to operators, the oldest first; returns how many were given.
-- Waiting: open leads nobody owns that came after the way was chosen, plus p_leads (written by this transaction, which
-- may have begun before the choice).
-- The room row is locked, so two leads that arrive together cannot take the same turn. It is always locked last
-- (customer, lead, room), and leads somebody else is changing right now are skipped: no deadlocks. The lead lock is
-- "no key": a task being moved holds the task and then writes the lead's history, which needs a key share of the lead.
create function app_private.hand_out(p_room uuid, p_leads uuid[] default '{}') returns int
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
    select i into k from generate_subscripts(ids, 1) i
    where r.lead_mode = 'auto' or earned[i] or loads[i] < r.quota_leads
    order by case when earned[i] then 0 else loads[i] end, i limit 1;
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

-- By result: the order that reaches the sum brings the waiting leads at once.
create function app_private.order_brings_leads() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_room uuid;
begin
  select u.room_id into v_room from public.users u join public.rooms r on r.id = u.room_id and r.lead_mode = 'quota'
  where u.id = new.created_by and u.role = 'operator' and u.is_active;
  if found then
    perform app_private.hand_out(v_room);
  end if;
  return null;
end
$$;
create trigger orders_bring_leads after insert on public.orders
  for each row execute function app_private.order_brings_leads();

create function app_private.ingest(p_source uuid, p jsonb, p_actor uuid, p_pipeline text, p_hand_out boolean) returns jsonb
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

create or replace function app_private.ingest(p_source uuid, p jsonb, p_actor uuid, p_pipeline text) returns jsonb
language sql set search_path = '' as $$
  select app_private.ingest(p_source, p, p_actor, p_pipeline, true);
$$;

create or replace function public.import_leads(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  r jsonb;
  v_phone text;
  v_res jsonb;
  v_lead uuid;
  v_ids uuid[] := '{}';
  v_room uuid;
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

      v_res := app_private.ingest('00000000-0000-4000-8000-000000000505', r - 'stage' - 'date' - 'row', u.id, 'lidlar', false);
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
      v_ids := v_ids || v_lead;
    exception when others then
      v_errors := v_errors || jsonb_build_object('row', (r ->> 'row')::int, 'error', regexp_replace(sqlerrm, '^[A-Z_]+: ', ''));
    end;
  end loop;
  -- After all rows: the room is locked last, and the last known stage of each lead is final.
  for v_room in select distinct room_id from public.leads where id = any(v_ids) loop
    perform app_private.hand_out(v_room, v_ids);
  end loop;
  return jsonb_build_object('created', v_created, 'duplicates', v_dups, 'errors', v_errors);
end $$;

revoke execute on function app_private.lead_turns(uuid), app_private.hand_out(uuid, uuid[]), app_private.order_brings_leads(),
  app_private.ingest(uuid, jsonb, uuid, text, boolean) from public, anon, authenticated;

-- Same rule as before, but a ROP without a room is refused too: "room = null" used to slip through the check.
create or replace function app_private.require_rop_of(p_room uuid) returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if (u.role = 'admin' or (u.role = 'rop' and u.room_id = p_room)) is not true then
    perform app_private.fail('FORBIDDEN', 'Bu amal xona ROPi yoki admin uchun');
  end if;
  return u;
end
$$;

-- The ROP (own room) or the admin chooses. Returns how many waiting leads were given at once.
create function public.set_lead_distribution(p_room uuid, p_mode text, p_leads int, p_sum bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_rop_of(p_room);
  r public.rooms;
begin
  if p_mode is null or p_mode not in ('manual', 'auto', 'quota') then
    perform app_private.fail('BAD_MODE', 'Taqsimlash usulini tanlang');
  end if;
  if p_leads is null or p_leads not between 1 and 100 then
    perform app_private.fail('BAD_LEADS', 'Lid soni 1 dan 100 gacha bo‘lsin');
  end if;
  if p_sum is null or p_sum not between 1 and 100000000000 then
    perform app_private.fail('BAD_SUM', 'Zakaz summasini so‘mda yozing');
  end if;
  select * into r from public.rooms where id = p_room for no key update;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Xona topilmadi');
  end if;
  -- Another way starts from now: leads that already wait stay with the ROP and the counts begin again.
  update public.rooms set lead_mode = p_mode, quota_leads = p_leads, quota_sum = p_sum,
    lead_mode_at = case when r.lead_mode is distinct from p_mode then now() else r.lead_mode_at end
  where id = p_room;
  return app_private.hand_out(p_room);
end
$$;

-- The room's choice and where each operator stands (the panel of the ROP).
create function public.lead_distribution(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_rop_of(p_room);
  v jsonb;
begin
  select jsonb_build_object(
    'mode', coalesce(r.lead_mode, case when app_private.single_operator(r.id) is null then 'manual' else 'auto' end),
    'chosen', r.lead_mode is not null, 'leads', r.quota_leads, 'sum', r.quota_sum,
    'waiting', (select count(*) from public.leads l
      where l.room_id = r.id and l.owner_id is null and l.pipeline = 'lidlar' and app_private.is_open(l.stage)),
    'operators', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.user_id, 'name', t.name, 'today', t.today, 'given', t.given,
        'sold', t.sold, 'ready', t.ready, 'turn', t.turn) order by t.name, t.user_id)
      from app_private.lead_turns(r.id) t), '[]'::jsonb)
  ) into v from public.rooms r where r.id = p_room;
  return v;
end
$$;
revoke execute on function public.set_lead_distribution(uuid, text, int, bigint), public.lead_distribution(uuid) from public, anon;
grant execute on function public.set_lead_distribution(uuid, text, int, bigint), public.lead_distribution(uuid) to authenticated;

-- p: {id?, name, kind, is_active, room_id?}. room_id: the room this ad brings leads to; '' — the first active room.
create or replace function public.admin_save_source(p jsonb, p_public_key text default null, p_secret_hash text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
  v_room uuid := nullif(p ->> 'room_id', '')::uuid;
begin
  if v_room is not null and not exists (select 1 from public.rooms where id = v_room and is_active) then
    perform app_private.fail('BAD_ROOM', 'Bu xona yopilgan. Faol xonani tanlang');
  end if;
  if v is null then
    insert into public.sources (name, kind, public_key, secret_hash, room_id)
    values (trim(p ->> 'name'), (p ->> 'kind')::public.source_kind, p_public_key, p_secret_hash, v_room)
    returning id into v;
  else
    update public.sources set name = trim(p ->> 'name'), is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      secret_hash = coalesce(p_secret_hash, secret_hash), room_id = case when p ? 'room_id' then v_room else room_id end
    where id = v and kind <> 'manual';
  end if;
  return v;
end
$$;
grant select (room_id) on public.sources to authenticated;
