-- U31 (docs/loyiha.md 15): the customer card like the approved picture.
-- 1) Address in three parts: region, district, street (customers.address is now the street line).
-- 2) Extra contacts of a customer (husband, son …) with a name. Changes are logged without the number.

alter table public.customers add column district text check (length(district) <= 80);
grant select (district) on public.customers to authenticated;

create table public.customer_contacts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  phone_e164 text not null check (phone_e164 ~ '^\+998[0-9]{9}$'),
  created_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  unique (customer_id, phone_e164)
);
create index customer_contacts_phone_idx on public.customer_contacts (phone_e164);
alter table public.customer_contacts enable row level security;
create policy customer_contacts_read on public.customer_contacts for select to authenticated using (
  exists (select 1 from public.leads l where l.customer_id = customer_contacts.customer_id and public.can_see_lead(l.id))
);
revoke all on public.customer_contacts from public, anon, authenticated;
grant select on public.customer_contacts to authenticated;

-- p: {id?, name, phone}. Returns the contact id.
create function public.save_contact(p_lead uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := left(nullif(btrim(coalesce(p ->> 'name', '')), ''), 80);
  v_phone text := app_private.normalize_phone(p ->> 'phone');
begin
  if v_name is null then
    perform app_private.fail('NAME_REQUIRED', 'Ismini yozing');
  end if;
  if v_phone is null then
    perform app_private.fail('BAD_PHONE', 'Raqamni to‘liq yozing');
  end if;
  if exists (select 1 from public.customers where id = l.customer_id and phone_e164 = v_phone) then
    perform app_private.fail('CONTACT_MAIN', 'Bu mijozning asosiy raqami');
  end if;
  if exists (select 1 from public.customer_contacts
              where customer_id = l.customer_id and phone_e164 = v_phone and id is distinct from v_id) then
    perform app_private.fail('CONTACT_EXISTS', 'Bu raqam qo‘shilgan');
  end if;
  if v_id is null then
    if (select count(*) from public.customer_contacts where customer_id = l.customer_id) >= 10 then
      perform app_private.fail('CONTACT_LIMIT', 'Ko‘pi bilan 10 ta kontakt');
    end if;
    insert into public.customer_contacts (customer_id, name, phone_e164, created_by)
    values (l.customer_id, v_name, v_phone, u.id) returning id into v_id;
    perform app_private.event(l.id, u.id, 'edited', null, null, null, jsonb_build_object('contact', v_name, 'action', 'added'));
  else
    update public.customer_contacts set name = v_name, phone_e164 = v_phone where id = v_id and customer_id = l.customer_id;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Kontakt topilmadi');
    end if;
    perform app_private.event(l.id, u.id, 'edited', null, null, null, jsonb_build_object('contact', v_name, 'action', 'changed'));
  end if;
  return v_id;
end
$$;

create function public.delete_contact(p_lead uuid, p_contact uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  v_name text;
begin
  delete from public.customer_contacts where id = p_contact and customer_id = l.customer_id returning name into v_name;
  if v_name is null then
    perform app_private.fail('NOT_FOUND', 'Kontakt topilmadi');
  end if;
  perform app_private.event(l.id, u.id, 'edited', null, null, null, jsonb_build_object('contact', v_name, 'action', 'removed'));
end
$$;
revoke execute on function public.save_contact(uuid, jsonb), public.delete_contact(uuid, uuid) from public, anon;
grant execute on function public.save_contact(uuid, jsonb), public.delete_contact(uuid, uuid) to authenticated;

-- A client is found by a contact's number too.
create or replace function public.find_leads_by_phone(p_phone text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id from public.leads l join public.customers c on c.id = l.customer_id
  where (c.phone_e164 = app_private.normalize_phone(p_phone)
         or exists (select 1 from public.customer_contacts k
                     where k.customer_id = c.id and k.phone_e164 = app_private.normalize_phone(p_phone)))
    and public.can_see_lead(l.id)
$$;

-- p: {full_name, region, district, address, product_id} — keys present are saved.
-- Another region empties the district and the street, another district empties the street (unless they come together).
create or replace function public.update_lead(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads;
  c public.customers;
  v_region text := nullif(btrim(coalesce(p ->> 'region', '')), '');
  v_district text := left(nullif(btrim(coalesce(p ->> 'district', '')), ''), 80);
  v_moved boolean;
begin
  -- Keep the same customer -> lead lock order as intake and confirmation.
  select * into c from public.customers where id = (
    select customer_id from public.leads where id = p_lead and public.can_see_lead(p_lead)
  ) for update;
  l := app_private.lead_for_change(p_lead);
  if p ? 'full_name' and nullif(trim(coalesce(p ->> 'full_name', '')), '') is null then
    perform app_private.fail('NAME_REQUIRED', 'Mijoz ismini yozing');
  end if;
  v_region := case when p ? 'region' then v_region else c.region end;
  v_moved := c.region is not null and v_region is distinct from c.region;
  v_district := case when p ? 'district' then v_district when v_moved then null else c.district end;
  -- A street typed before districts existed stays when the district is chosen for the first time.
  v_moved := v_moved or (c.district is not null and v_district is distinct from c.district);
  update public.customers set
    full_name = case when p ? 'full_name' then trim(p ->> 'full_name') else full_name end,
    region = v_region,
    district = v_district,
    address = case when p ? 'address' then nullif(trim(coalesce(p ->> 'address', '')), '')
                   when v_moved and p ? 'district' or v_moved and p ? 'region' then null
                   else address end
  where id = l.customer_id;
  if p ? 'product_id' then
    update public.leads set product_id = nullif(p ->> 'product_id', '')::uuid, updated_at = now() where id = l.id;
  end if;
  perform app_private.event(l.id, u.id, 'edited', null, null, null, p - 'note');
end
$$;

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
  l.room_id, r.name as room_name, l.pipeline, l.stage_version, c.district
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

-- PBX call log: a call with an extra contact belongs to the client, but it says nothing about the client's own number.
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
  v_customers uuid[];
  v_contact text;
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
    -- The client's own number first; else an extra contact (husband, son …) of one client.
    select array_agg(id) into v_customers from public.customers where phone_e164 = v_phone;
    if v_customers is null then
      select array_agg(customer_id), min(name) into v_customers, v_contact from public.customer_contacts where phone_e164 = v_phone;
    end if;
    -- If the two open boards both match this extension, the PBX payload
    -- cannot identify the card. Keep the call log but don't change either board.
    select count(*) into v_matches
    from public.leads l2 join public.customers c on c.id = l2.customer_id
    where c.id = any(v_customers) and app_private.is_open(l2.stage)
      and ((l2.owner_id is not distinct from op.id) or not exists (
        select 1 from public.leads own
        where own.customer_id = c.id and app_private.is_open(own.stage) and own.owner_id = op.id
      ));
    if v_matches <= 1 then
      select l2.* into l from public.leads l2 join public.customers c on c.id = l2.customer_id
      where c.id = any(v_customers)
      order by app_private.is_open(l2.stage) desc, (l2.owner_id is not distinct from op.id) desc, l2.created_at desc
      limit 1;
    end if;
  end if;

  insert into public.calls (call_id, lead_id, user_id, phone_e164, direction, status, duration_sec, recording_url, started_at)
  values (v_call, l.id, op.id, v_phone, v_dir, v_status, v_dur, v_rec, v_at);

  if l.id is not null then
    perform app_private.event(l.id, op.id, 'call', null, null, null,
      jsonb_strip_nulls(jsonb_build_object('direction', v_dir, 'status', v_status, 'duration', v_dur, 'recording_url', v_rec,
        'call_id', v_call, 'contact', v_contact)));

    -- Unanswered outgoing call → "Ko'tarmadi" (as the operator who called), unless they already marked it.
    if v_contact is null and v_dir = 'out' and v_status in ('no_answer', 'busy') and op.id is not null and l.owner_id = op.id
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
