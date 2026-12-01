-- v2.2 D2 (docs/loyiha.md 12): rooms, ROP, manual distribution, monthly plans in so'm.
-- Visibility: admin — everything; ROP — their room; operator — only leads assigned to them.

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 60),
  -- ISO weekdays the room works (1 = Monday … 7 = Sunday). Default: Sunday off.
  workdays smallint[] not null default '{1,2,3,4,5,6}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
insert into public.rooms (id, name) values ('00000000-0000-4000-8000-000000000201', '1-xona');

alter table public.users add column room_id uuid references public.rooms (id);
alter table public.leads add column room_id uuid references public.rooms (id);
alter table public.sources add column room_id uuid references public.rooms (id);
update public.users set room_id = '00000000-0000-4000-8000-000000000201' where role <> 'admin';
update public.leads set room_id = '00000000-0000-4000-8000-000000000201';
create index leads_room_idx on public.leads (room_id, stage);
create index leads_owner_idx on public.leads (owner_id) where owner_id is not null;

create or replace function app_private.default_room() returns uuid
language sql stable set search_path = '' as $$
  select id from public.rooms where is_active order by created_at limit 1
$$;

-- The room's only active operator (auto-assign while a room has one), else null.
create or replace function app_private.single_operator(p_room uuid) returns uuid
language sql stable set search_path = '' as $$
  select case when count(*) = 1 then min(id::text)::uuid end
  from public.users where room_id = p_room and role = 'operator' and is_active
$$;

-- Leads that nobody owns yet in rooms with a single operator go to that operator (current one-operator setup).
update public.leads l set owner_id = app_private.single_operator(l.room_id)
where l.owner_id is null and app_private.single_operator(l.room_id) is not null;
update public.tasks t set assignee_id = l.owner_id from public.leads l
where t.lead_id = l.id and t.assignee_id is null and l.owner_id is not null;

create or replace function public.current_room_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select room_id from public.users where id = auth.uid() and is_active
$$;

create or replace function public.can_see_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead
      and (public.current_app_role() = 'admin'
           or (public.current_app_role() = 'rop' and l.room_id = public.current_room_id())
           or (public.current_app_role() = 'operator' and l.owner_id = auth.uid()))
  )
$$;

drop policy leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (
  public.current_app_role() = 'admin'
  or (public.current_app_role() = 'rop' and room_id = public.current_room_id())
  or (public.current_app_role() = 'operator' and owner_id = auth.uid())
);

drop policy tasks_read on public.tasks;
create policy tasks_read on public.tasks for select to authenticated using (
  public.current_app_role() = 'admin'
  or assignee_id = auth.uid()
  or created_by = auth.uid()
  or (public.current_app_role() = 'rop' and lead_id is not null and public.can_see_lead(lead_id))
);

drop policy users_read on public.users;
create policy users_read on public.users for select to authenticated using (
  public.current_app_role() = 'admin' or id = auth.uid() or (room_id is not null and room_id = public.current_room_id())
);

alter table public.rooms enable row level security;
create policy rooms_read on public.rooms for select to authenticated using (
  public.current_app_role() = 'admin' or id = public.current_room_id()
);
grant select on public.rooms to authenticated;

-- Monthly plan per operator, in so'm (set by the room's ROP or admin).
create table public.plans (
  user_id uuid not null references public.users (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount bigint not null check (amount >= 0),
  set_by uuid references public.users (id),
  updated_at timestamptz not null default now(),
  primary key (user_id, month)
);
alter table public.plans enable row level security;
create policy plans_read on public.plans for select to authenticated using (
  public.current_app_role() = 'admin' or user_id = auth.uid()
  or (public.current_app_role() = 'rop' and exists (select 1 from public.users u where u.id = plans.user_id and u.room_id = public.current_room_id()))
);
grant select on public.plans to authenticated;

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

  select id into v_open from public.leads where customer_id = v_customer.id and app_private.is_open(stage);
  if v_open is not null then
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
  insert into public.leads (customer_id, product_id, source_id, owner_id, room_id, note, is_repeat)
  values (v_customer.id, v_product, p_source, v_owner, v_room, v_note, v_repeat)
  returning id into v_lead;

  insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
  values (v_lead, 'call', now(), v_owner, p_actor);

  perform app_private.event(v_lead, p_actor, 'created', null, 'new', v_note, jsonb_build_object('source_id', p_source));
  return jsonb_build_object('id', v_lead, 'duplicate', false, 'repeat', v_repeat);
end
$$;

-- ROP (own room) or admin gives leads to an operator; open tasks follow the lead.
create or replace function public.assign_leads(p_leads uuid[], p_operator uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  op public.users;
  n int;
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Lidni faqat ROP yoki admin biriktiradi');
  end if;
  select * into op from public.users where id = p_operator and is_active and role = 'operator';
  if not found then
    perform app_private.fail('BAD_OPERATOR', 'Operator topilmadi');
  end if;
  if u.role = 'rop' and op.room_id is distinct from u.room_id then
    perform app_private.fail('FORBIDDEN', 'Bu operator boshqa xonada');
  end if;
  if exists (select 1 from public.leads where id = any(p_leads) and not public.can_see_lead(id)) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  insert into public.lead_events (lead_id, actor_id, kind, note, data)
  select l.id, u.id, 'assigned', op.full_name, jsonb_build_object('from', l.owner_id, 'to', op.id)
  from public.leads l where l.id = any(p_leads) and l.owner_id is distinct from op.id;
  update public.leads set owner_id = op.id, room_id = op.room_id, updated_at = now()
  where id = any(p_leads) and owner_id is distinct from op.id;
  get diagnostics n = row_count;
  update public.tasks set assignee_id = op.id
  where lead_id = any(p_leads) and done_at is null and canceled_at is null;
  return n;
end
$$;

create or replace function app_private.require_rop_of(p_room uuid) returns public.users
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if not (u.role = 'admin' or (u.role = 'rop' and u.room_id = p_room)) then
    perform app_private.fail('FORBIDDEN', 'Bu amal xona ROPi yoki admin uchun');
  end if;
  return u;
end
$$;

create or replace function public.set_plan(p_user uuid, p_month date, p_amount bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.users;
  u public.users;
begin
  select * into t from public.users where id = p_user;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Operator topilmadi');
  end if;
  u := app_private.require_rop_of(t.room_id);
  if p_amount is null or p_amount < 0 then
    perform app_private.fail('BAD_AMOUNT', 'Rejani so‘mda yozing');
  end if;
  insert into public.plans (user_id, month, amount, set_by) values (p_user, date_trunc('month', p_month)::date, p_amount, u.id)
  on conflict (user_id, month) do update set amount = excluded.amount, set_by = excluded.set_by, updated_at = now();
end
$$;

create or replace function public.set_room_workdays(p_room uuid, p_days smallint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_rop_of(p_room);
begin
  if p_days is null or cardinality(p_days) = 0 or exists (select 1 from unnest(p_days) d where d not between 1 and 7) then
    perform app_private.fail('BAD_DAYS', 'Kamida bitta ish kunini tanlang');
  end if;
  update public.rooms set workdays = (select array_agg(distinct d order by d) from unnest(p_days) d) where id = p_room;
end
$$;

create or replace function public.admin_save_room(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
begin
  if v is null then
    insert into public.rooms (name) values (trim(p ->> 'name')) returning id into v;
  else
    update public.rooms set name = trim(p ->> 'name'), is_active = coalesce((p ->> 'is_active')::boolean, is_active) where id = v;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('NAME_TAKEN', 'Bunday xona bor');
  return null;
end
$$;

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
    insert into public.users (login, full_name, role, room_id, must_change_password)
    values (lower(trim(p ->> 'login')), trim(p ->> 'full_name'), coalesce(nullif(p ->> 'role', ''), 'operator')::public.app_role,
      nullif(p ->> 'room_id', '')::uuid, true)
    returning id into v;
    insert into app_private.credentials (user_id, password_hash) values (v, p_hash);
  else
    if v = u.id and (coalesce((p ->> 'is_active')::boolean, true) = false or coalesce(p ->> 'role', 'admin') <> 'admin') then
      perform app_private.fail('FORBIDDEN', 'O‘zingizni o‘chira yoki rolingizni o‘zgartira olmaysiz');
    end if;
    update public.users set
      login = lower(trim(p ->> 'login')), full_name = trim(p ->> 'full_name'),
      role = coalesce(nullif(p ->> 'role', ''), role::text)::public.app_role,
      is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      room_id = case when p ? 'room_id' then nullif(p ->> 'room_id', '')::uuid else room_id end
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

-- Working days left in the month from p_day (inclusive) for a room.
create or replace function public.workdays_left(p_room uuid, p_day date) returns int
language sql stable set search_path = '' as $$
  select count(*)::int
  from generate_series(p_day, (date_trunc('month', p_day) + interval '1 month - 1 day')::date, interval '1 day') d
  where extract(isodow from d)::smallint = any(coalesce((select workdays from public.rooms where id = p_room), '{1,2,3,4,5,6}'))
$$;

-- "Mening rejam": plan, sold this month (confirmed orders the operator made), what is needed today.
create or replace function public.plan_status(p_user uuid default null, p_day date default null) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with d as (select coalesce(p_day, (now() at time zone 'Asia/Tashkent')::date) as day, coalesce(p_user, auth.uid()) as uid),
  u as (select x.id, x.room_id from public.users x, d where x.id = d.uid),
  b as (select * from public.local_month_bounds((select day from d))),
  p as (select coalesce((select amount from public.plans, d where user_id = d.uid and month = date_trunc('month', d.day)::date), 0) as plan),
  s as (
    select coalesce(sum(o.total) filter (where true), 0)::bigint as sold,
      coalesce(sum(o.total) filter (where (o.confirmed_at at time zone 'Asia/Tashkent')::date = (select day from d)), 0)::bigint as sold_today,
      count(*)::int as orders
    from public.orders o, b, d
    where o.status = 'confirmed' and o.created_by = d.uid and o.confirmed_at >= b.starts and o.confirmed_at < b.ends
  ),
  w as (select public.workdays_left((select room_id from u), (select day from d)) as left_days)
  select jsonb_build_object(
    'plan', p.plan, 'sold', s.sold, 'sold_today', s.sold_today, 'orders', s.orders,
    'remaining', greatest(p.plan - s.sold, 0),
    'days_left', w.left_days,
    -- needed today = what was left this morning ÷ working days left (today included)
    'today_needed', case when w.left_days > 0 then ceil(greatest(p.plan - (s.sold - s.sold_today), 0)::numeric / w.left_days)::bigint else greatest(p.plan - s.sold, 0) end,
    'progress', case when p.plan > 0 then round(100.0 * s.sold / p.plan) else null end
  ) from p, s, w
$$;

revoke execute on function public.current_room_id(), public.assign_leads(uuid[], uuid), public.set_plan(uuid, date, bigint),
  public.set_room_workdays(uuid, smallint[]), public.admin_save_room(jsonb), public.workdays_left(uuid, date),
  public.plan_status(uuid, date) from public, anon;
grant execute on function public.current_room_id(), public.assign_leads(uuid[], uuid), public.set_plan(uuid, date, bigint),
  public.set_room_workdays(uuid, smallint[]), public.admin_save_room(jsonb), public.workdays_left(uuid, date),
  public.plan_status(uuid, date) to authenticated;
revoke execute on function app_private.default_room(), app_private.single_operator(uuid), app_private.require_rop_of(uuid) from public, anon, authenticated;

-- Views: owner and room for screens (new columns at the end).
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
  l.room_id, r.name as room_name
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

-- Signed-in user with room.
create or replace function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'login', u.login, 'full_name', u.full_name, 'role', u.role,
    'must_change_password', u.must_change_password, 'room_id', u.room_id, 'room_name', r.name)
  from public.users u left join public.rooms r on r.id = u.room_id
  where u.id = auth.uid() and u.is_active
$$;
