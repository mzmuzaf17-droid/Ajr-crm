-- Backend plan step 4: automatic assignment inside the lead's room, chosen per room by the admin.
-- manual (default, the MVP rule M6: the ROP assigns) · round_robin (operators take turns) ·
-- least_open (the operator with the fewest open leads; turns break a tie). Only active operators of the room.
-- A lead keeps its room; a lead that already has an owner (the operator's own, a repeat) is left alone.

alter table public.rooms add column assign_mode text not null default 'manual'
  check (assign_mode in ('manual', 'round_robin', 'least_open'));
alter table public.users add column last_auto_lead_at timestamptz;

create function app_private.auto_assign() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_mode text;
  op public.users;
begin
  -- Lock the room: two leads arriving together do not pick the same operator's turn.
  select assign_mode into v_mode from public.rooms where id = new.room_id for update;
  if v_mode is null or v_mode = 'manual' then
    return null;
  end if;
  select u.* into op from public.users u
  where u.role = 'operator' and u.is_active and u.room_id = new.room_id
  order by
    case when v_mode = 'least_open' then (
      select count(*) from public.leads l
      where l.owner_id = u.id and l.pipeline = 'lidlar' and l.stage::text not in ('success', 'refused', 'invalid'))
    else 0 end,
    u.last_auto_lead_at nulls first, u.id
  limit 1;
  if not found then
    return null;
  end if;
  update public.leads set owner_id = op.id where id = new.id;
  update public.users set last_auto_lead_at = now() where id = op.id;
  insert into public.lead_events (lead_id, kind, note, data)
  values (new.id, 'assigned', op.full_name, jsonb_build_object('from', null, 'to', op.id, 'auto', true));
  return null;
end $$;

revoke execute on function app_private.auto_assign() from public;

create trigger leads_auto_assign after insert on public.leads
  for each row when (new.owner_id is null and new.room_id is not null and new.pipeline = 'lidlar')
  execute function app_private.auto_assign();

-- Copy of admin_save_room (20261204000100) + assign_mode.
create or replace function public.admin_save_room(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
begin
  if p ? 'assign_mode' and (p ->> 'assign_mode') not in ('manual', 'round_robin', 'least_open') then
    perform app_private.fail('BAD_MODE', 'Taqsimlash usuli noto‘g‘ri');
  end if;
  if v is null then
    insert into public.rooms (name, assign_mode) values (trim(p ->> 'name'), coalesce(p ->> 'assign_mode', 'manual'))
    returning id into v;
  else
    update public.rooms set name = trim(p ->> 'name'), is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      assign_mode = coalesce(p ->> 'assign_mode', assign_mode)
    where id = v;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('NAME_TAKEN', 'Bunday xona bor');
  return null;
end
$$;
