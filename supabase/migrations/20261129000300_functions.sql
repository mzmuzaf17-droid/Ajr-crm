-- Business rules (docs/spec.md sections 5 and 6). Every write path lives here,
-- in one transaction per call. Errors are raised as 'CODE: o''zbekcha matn'.

-- Internals -------------------------------------------------------------------

create or replace function app_private.fail(p_code text, p_message text) returns void
language plpgsql set search_path = '' as $$
begin
  raise exception '%: %', p_code, p_message using errcode = 'P0001';
end
$$;

create or replace function app_private.setting(p_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select value from public.app_settings where key = p_key
$$;

create or replace function app_private.tz() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(app_private.setting('timezone') #>> '{}', 'Asia/Tashkent')
$$;

create or replace function public.normalize_phone(p_raw text) returns text
language plpgsql immutable set search_path = '' as $$
declare
  d text := regexp_replace(coalesce(p_raw, ''), '[^0-9]', '', 'g');
begin
  if length(d) = 12 and left(d, 3) = '998' then
    return '+' || d;
  elsif length(d) = 9 then
    return '+998' || d;
  elsif length(d) = 13 and left(d, 4) = '0998' then
    return '+' || substr(d, 2);
  end if;
  return null;
end
$$;

create or replace function app_private.event(p_lead_id uuid, p_kind public.lead_event_kind, p_data jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.lead_events (lead_id, actor_id, kind, data) values (p_lead_id, auth.uid(), p_kind, coalesce(p_data, '{}'::jsonb));
$$;

create or replace function app_private.notify(
  p_user uuid, p_kind public.notification_kind, p_lead_id uuid, p_payload jsonb default '{}'::jsonb
) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user is not distinct from auth.uid() then
    return;
  end if;
  insert into public.notifications (user_id, kind, lead_id, actor_id, payload)
  values (p_user, p_kind, p_lead_id, auth.uid(), coalesce(p_payload, '{}'::jsonb));
end
$$;

create or replace function app_private.audit(p_action text, p_entity text, p_entity_id uuid, p_meta jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor_id, action, entity, entity_id, meta) values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_meta, '{}'::jsonb));
$$;

create or replace function app_private.require_role(variadic p_roles public.app_role[]) returns public.app_role
language plpgsql stable security definer set search_path = '' as $$
declare
  r public.app_role := public.current_app_role();
begin
  if r is null then
    perform app_private.fail('UNAUTHENTICATED', 'Tizimga qayta kiring');
  end if;
  if not (r = any (p_roles)) then
    perform app_private.fail('FORBIDDEN', 'Bu amal sizga ruxsat etilmagan');
  end if;
  return r;
end
$$;

-- Load a lead for a change: visibility, role, optimistic version, soft lock, confirmed order lock.
create or replace function app_private.lead_for_change(p_lead_id uuid, p_version int, p_allow_confirmed boolean default false)
returns public.leads language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
  r public.app_role := public.current_app_role();
begin
  if r is null then
    perform app_private.fail('UNAUTHENTICATED', 'Tizimga qayta kiring');
  end if;
  select * into l from public.leads where id = p_lead_id for update;
  if not found or not public.lead_visible(l.room_id, l.assigned_to) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  if r = 'director' then
    perform app_private.fail('FORBIDDEN', 'Direktor faqat ko''radi');
  end if;
  if p_version is not null and l.version <> p_version then
    perform app_private.fail('VERSION_CONFLICT', 'Kartochka yangilandi, qayta yuklang');
  end if;
  if l.order_review = 'confirmed' and r <> 'admin' and not p_allow_confirmed then
    perform app_private.fail('ORDER_LOCKED', 'Tasdiqlangan buyurtmani o''zgartirib bo''lmaydi');
  end if;
  if l.locked_by is not null and l.locked_by <> auth.uid() and l.locked_until > now() and r = 'operator' then
    perform app_private.fail('LOCKED', 'Kartochkada hozir boshqa xodim ishlayapti');
  end if;
  return l;
end
$$;

create or replace function app_private.bump(p_lead_id uuid) returns int
language sql security definer set search_path = '' as $$
  update public.leads set version = version + 1, last_activity_at = now() where id = p_lead_id returning version;
$$;

create or replace function app_private.cancel_open_tasks(p_lead_id uuid, p_only_calls boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t record;
begin
  for t in
    update public.tasks set status = 'canceled'
    where lead_id = p_lead_id and status = 'open' and (not p_only_calls or kind in ('callback', 'retry'))
    returning id, kind
  loop
    perform app_private.event(p_lead_id, 'task_canceled', jsonb_build_object('task_id', t.id, 'kind', t.kind));
  end loop;
end
$$;

create or replace function app_private.add_task(
  p_lead_id uuid, p_kind public.task_kind, p_due_at timestamptz, p_assignee uuid, p_note text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_assignee is null then
    return null;
  end if;
  insert into public.tasks (lead_id, kind, due_at, assignee_id, note, created_by)
  values (p_lead_id, p_kind, p_due_at, p_assignee, nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  perform app_private.event(p_lead_id, 'task_created', jsonb_build_object('task_id', v_id, 'kind', p_kind, 'due_at', p_due_at));
  return v_id;
end
$$;

-- Shift window (D-26): the start/end of the working window for an operator's shift on a local date.
create or replace function app_private.shift_window(p_shift public.shift_kind)
returns table (start_time time, end_time time) language sql stable security definer set search_path = '' as $$
  select (w ->> 'start')::time, (w ->> 'end')::time
  from (select app_private.setting('shifts') -> coalesce(p_shift::text, 'all') as w) s
$$;

-- Move a moment into the shift window: before start -> same day start; at/after end -> next day start.
create or replace function public.shift_into_window(p_at timestamptz, p_shift public.shift_kind)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  tz text := app_private.tz();
  local_ts timestamp := p_at at time zone tz;
  w record;
begin
  select * into w from app_private.shift_window(p_shift);
  if local_ts::time < w.start_time then
    return (local_ts::date + w.start_time) at time zone tz;
  elsif local_ts::time >= w.end_time then
    return ((local_ts::date + 1) + w.start_time) at time zone tz;
  end if;
  return p_at;
end
$$;

-- No-answer schedule (spec 6.3, A03): attempt N -> next retry moment, inside the shift.
create or replace function public.next_retry_at(p_attempt int, p_from timestamptz, p_shift public.shift_kind)
returns timestamptz language plpgsql stable security definer set search_path = '' as $$
declare
  sched jsonb := coalesce(app_private.setting('no_answer_schedule'), '["15m","1h","3h","next_day_10:00","daily_10:00"]');
  idx int := least(greatest(p_attempt, 1), jsonb_array_length(sched)) - 1;
  step text := sched ->> idx;
  tz text := app_private.tz();
  local_ts timestamp := p_from at time zone tz;
  target timestamptz;
begin
  if step ~ '^[0-9]+m$' then
    target := p_from + make_interval(mins => left(step, -1)::int);
  elsif step ~ '^[0-9]+h$' then
    target := p_from + make_interval(hours => left(step, -1)::int);
  elsif step ~ '^(next_day|daily)_[0-9]{2}:[0-9]{2}$' then
    target := ((local_ts::date + 1) + (case when step like 'next_day_%' then split_part(step, '_', 3)
                                            else split_part(step, '_', 2) end)::time) at time zone tz;
  else
    target := p_from + interval '1 hour';
  end if;
  return public.shift_into_window(target, p_shift);
end
$$;

-- Session helpers ---------------------------------------------------------------

create or replace function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'full_name', p.full_name, 'role', p.role, 'room_id', p.room_id, 'room_name', r.name,
    'shift', p.shift, 'work_status', p.work_status, 'theme', p.theme, 'must_change_password', p.must_change_password
  )
  from public.profiles p left join public.rooms r on r.id = p.room_id
  where p.id = auth.uid() and p.is_active
$$;

create or replace function public.set_work_status(p_status public.work_status) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_role('operator', 'manager', 'admin');
  update public.profiles set work_status = p_status where id = auth.uid();
  if p_status = 'working' then
    if not exists (select 1 from public.work_sessions where profile_id = auth.uid() and ended_at is null) then
      insert into public.work_sessions (profile_id) values (auth.uid());
    end if;
  else
    update public.work_sessions set ended_at = now() where profile_id = auth.uid() and ended_at is null;
  end if;
end
$$;

create or replace function public.set_theme(p_theme public.theme_pref) returns void
language sql security definer set search_path = '' as $$
  update public.profiles set theme = p_theme where id = auth.uid();
$$;

-- Lead intake ------------------------------------------------------------------------

create or replace function app_private.upsert_customer(p_phone text, p_raw text, p_name text, out customer_id uuid, out is_returning boolean)
language plpgsql security definer set search_path = '' as $$
begin
  is_returning := false;
  if p_phone is not null then
    select id into customer_id from public.customers where phone_e164 = p_phone;
    if found then
      is_returning := exists (select 1 from public.leads where leads.customer_id = upsert_customer.customer_id);
      update public.customers set full_name = coalesce(full_name, nullif(trim(p_name), '')) where id = customer_id;
      return;
    end if;
  end if;
  insert into public.customers (phone_e164, phone_raw, full_name)
  values (p_phone, p_raw, nullif(trim(coalesce(p_name, '')), ''))
  returning id into customer_id;
end
$$;

-- Webhook intake (spec 6.1, 6.2, 8.1, D-27). Executed by the server (owner role) only.
create or replace function public.ingest_application(p_source_key text, p_external_id text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.sources;
  v_phone text;
  v_raw text := nullif(trim(coalesce(p_payload ->> 'phone', '')), '');
  v_name text := nullif(trim(coalesce(p_payload ->> 'name', '')), '');
  c record;
  v_lead uuid;
  v_recent int;
begin
  select * into s from public.sources where public_key = p_source_key and is_active;
  if not found then
    perform app_private.fail('SOURCE_NOT_FOUND', 'Manba topilmadi');
  end if;

  if p_external_id is not null and exists (
    select 1 from public.lead_applications where source_id = s.id and external_id = p_external_id
  ) then
    return jsonb_build_object('status', 'duplicate_request');
  end if;

  if v_raw is null then
    return jsonb_build_object('status', 'ignored');
  end if;

  select count(*) into v_recent from public.lead_applications
  where source_id = s.id and received_at > now() - interval '1 minute';
  if v_recent >= 120 then
    perform app_private.fail('RATE_LIMIT', 'Juda ko''p so''rov');
  end if;

  v_phone := public.normalize_phone(v_raw);
  select * into c from app_private.upsert_customer(v_phone, v_raw, v_name);

  insert into public.leads (customer_id, room_id, source_id, full_name, product_interest, phone_invalid, is_returning, utm)
  values (c.customer_id, s.room_id, s.id, v_name, nullif(trim(coalesce(p_payload ->> 'product', '')), ''),
          v_phone is null, c.is_returning, nullif(p_payload -> 'utm', '{}'::jsonb))
  returning id into v_lead;

  insert into public.lead_private (lead_id, form_answers) values (v_lead, coalesce(p_payload -> 'answers', '{}'::jsonb));
  insert into public.lead_applications (lead_id, source_id, external_id, payload, dedup_result)
  values (v_lead, s.id, p_external_id, p_payload - 'answers',
          case when c.is_returning then 'returning_customer'::public.dedup_result else 'new_customer' end);
  perform app_private.event(v_lead, 'created', jsonb_build_object('source', s.name, 'returning', c.is_returning));

  return jsonb_build_object('status', 'created', 'lead_id', v_lead, 'returning', c.is_returning);
end
$$;

-- Manual / incoming call lead (spec 6.1, 7.6).
create or replace function public.create_manual_lead(
  p_phone text, p_full_name text, p_kind public.source_kind, p_product_interest text, p_note text, p_room_id uuid
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('operator', 'manager', 'admin');
  v_room uuid;
  v_phone text := public.normalize_phone(p_phone);
  v_source uuid;
  c record;
  v_lead uuid;
begin
  if v_phone is null then
    perform app_private.fail('PHONE_INVALID', 'Telefon raqami noto''g''ri');
  end if;
  if p_kind not in ('manual', 'incoming_call') then
    perform app_private.fail('INVALID', 'Manba turi noto''g''ri');
  end if;
  v_room := case when r = 'admin' then p_room_id else public.current_room_id() end;
  if v_room is null then
    perform app_private.fail('ROOM_REQUIRED', 'Xonani tanlang');
  end if;
  select id into v_source from public.sources where kind = p_kind and room_id is null and is_active order by created_at limit 1;

  select * into c from app_private.upsert_customer(v_phone, p_phone, p_full_name);
  insert into public.leads (customer_id, room_id, source_id, full_name, product_interest, is_returning, created_by,
                            assigned_to, assigned_at)
  values (c.customer_id, v_room, v_source, nullif(trim(coalesce(p_full_name, '')), ''),
          nullif(trim(coalesce(p_product_interest, '')), ''), c.is_returning, auth.uid(),
          case when r = 'operator' then auth.uid() end, case when r = 'operator' then now() end)
  returning id into v_lead;
  insert into public.lead_private (lead_id) values (v_lead);
  insert into public.lead_applications (lead_id, source_id, payload, dedup_result)
  values (v_lead, v_source, jsonb_build_object('kind', p_kind, 'name', p_full_name),
          case when c.is_returning then 'returning_customer'::public.dedup_result else 'new_customer' end);
  perform app_private.event(v_lead, 'created', jsonb_build_object('kind', p_kind, 'returning', c.is_returning));
  if r = 'operator' then
    perform app_private.event(v_lead, 'assigned', jsonb_build_object('to', auth.uid(), 'self', true));
  end if;
  if nullif(trim(coalesce(p_note, '')), '') is not null then
    insert into public.messages (lead_id, author_id, body) values (v_lead, auth.uid(), left(trim(p_note), 2000));
  end if;
  return v_lead;
end
$$;

-- Duplicate check for manual entry (spec 6.2): only yes/no, owner name and date.
create or replace function public.check_duplicate(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_phone text := public.normalize_phone(p_phone);
  rec record;
begin
  perform app_private.require_role('operator', 'manager', 'admin', 'director');
  if v_phone is null then
    return jsonb_build_object('exists', false, 'valid', false);
  end if;
  select l.id, l.created_at, l.room_id, l.assigned_to, p.full_name as owner_name, count(*) over () as total
  into rec
  from public.customers c
  join public.leads l on l.customer_id = c.id
  left join public.profiles p on p.id = l.assigned_to
  where c.phone_e164 = v_phone
  order by l.created_at desc
  limit 1;
  if not found then
    return jsonb_build_object('exists', false, 'valid', true);
  end if;
  return jsonb_build_object(
    'exists', true, 'valid', true, 'owner_name', rec.owner_name, 'created_at', rec.created_at, 'total', rec.total,
    'lead_id', case when public.lead_visible(rec.room_id, rec.assigned_to) then rec.id end
  );
end
$$;

-- Admin: route a roomless lead to a room (AC-14).
create or replace function public.send_to_room(p_lead_id uuid, p_room_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads;
begin
  perform app_private.require_role('admin');
  select * into l from public.leads where id = p_lead_id for update;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  if l.room_id is not null then
    perform app_private.fail('INVALID', 'Lid allaqachon xonada');
  end if;
  update public.leads set room_id = p_room_id where id = p_lead_id;
  perform app_private.event(p_lead_id, 'room_changed', jsonb_build_object('to', p_room_id));
  perform app_private.bump(p_lead_id);
end
$$;

-- Distribution (spec 6.5) ---------------------------------------------------------------

create or replace function app_private.check_operator(p_operator uuid, p_room uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.profiles;
begin
  select * into o from public.profiles where id = p_operator;
  if not found or o.role <> 'operator' or not o.is_active then
    perform app_private.fail('INVALID_OPERATOR', 'Operator topilmadi');
  end if;
  if o.room_id is distinct from p_room then
    perform app_private.fail('INVALID_OPERATOR', 'Operator boshqa xonada');
  end if;
  if o.work_status <> 'working' then
    perform app_private.fail('OPERATOR_NOT_WORKING', 'Bu xodim hozir ishda emas');
  end if;
end
$$;

create or replace function public.assign_leads(p_lead_ids uuid[], p_operator uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  v_room uuid;
  v_count int;
  v_batch uuid;
  v_id uuid;
begin
  if coalesce(array_length(p_lead_ids, 1), 0) = 0 then
    perform app_private.fail('EMPTY', 'Lidlarni belgilang');
  end if;
  select min(room_id::text)::uuid, count(*)
  into v_room, v_count
  from public.leads where id = any (p_lead_ids);
  if v_count <> array_length(p_lead_ids, 1)
     or exists (select 1 from public.leads where id = any (p_lead_ids) and (room_id is distinct from v_room or room_id is null)) then
    perform app_private.fail('INVALID', 'Lidlar bitta xonada bo''lishi kerak');
  end if;
  if r = 'manager' and v_room is distinct from public.current_room_id() then
    perform app_private.fail('FORBIDDEN', 'Bu lidlar sizning xonangizda emas');
  end if;
  if exists (select 1 from public.leads where id = any (p_lead_ids) and (assigned_to is not null or stage <> 'new')) then
    perform app_private.fail('ALREADY_ASSIGNED', 'Ba''zi lidlar allaqachon biriktirilgan');
  end if;
  perform app_private.check_operator(p_operator, v_room);

  insert into public.batches (room_id, operator_id, created_by, lead_count, lead_cost_snapshot)
  select v_room, p_operator, auth.uid(), v_count, rm.lead_cost from public.rooms rm where rm.id = v_room
  returning id into v_batch;

  for v_id in select id from public.leads where id = any (p_lead_ids) for update loop
    update public.leads set assigned_to = p_operator, assigned_at = now(), batch_id = v_batch where id = v_id;
    perform app_private.event(v_id, 'assigned', jsonb_build_object('to', p_operator, 'batch_id', v_batch));
    perform app_private.bump(v_id);
  end loop;
  perform app_private.notify(p_operator, 'leads_assigned', null, jsonb_build_object('count', v_count, 'batch_id', v_batch));
  return v_batch;
end
$$;

create or replace function public.reassign_leads(p_lead_ids uuid[], p_to uuid, p_reason text) returns int
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  l public.leads;
  n int := 0;
begin
  if length(trim(coalesce(p_reason, ''))) < 3 then
    perform app_private.fail('REASON_REQUIRED', 'O''tkazish sababini yozing');
  end if;
  for l in select * from public.leads where id = any (p_lead_ids) for update loop
    if r = 'manager' and l.room_id is distinct from public.current_room_id() then
      perform app_private.fail('FORBIDDEN', 'Bu lid sizning xonangizda emas');
    end if;
    if l.stage not in ('new', 'no_answer', 'callback') then
      perform app_private.fail('STAGE_CLOSED', 'Yopilgan lidni o''tkazib bo''lmaydi');
    end if;
    if l.assigned_to is not distinct from p_to then
      continue;
    end if;
    perform app_private.check_operator(p_to, l.room_id);
    update public.leads set assigned_to = p_to, assigned_at = now() where id = l.id;
    update public.tasks set assignee_id = p_to where lead_id = l.id and status = 'open';
    perform app_private.event(l.id, 'reassigned', jsonb_build_object('from', l.assigned_to, 'to', p_to, 'reason', trim(p_reason)));
    perform app_private.notify(l.assigned_to, 'lead_reassigned', l.id, jsonb_build_object('direction', 'out', 'reason', trim(p_reason)));
    perform app_private.notify(p_to, 'lead_reassigned', l.id, jsonb_build_object('direction', 'in', 'reason', trim(p_reason)));
    perform app_private.bump(l.id);
    n := n + 1;
  end loop;
  return n;
end
$$;

create or replace function public.set_room_lead_cost(p_room_id uuid, p_cost bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  v_old bigint;
begin
  if r = 'manager' and p_room_id is distinct from public.current_room_id() then
    perform app_private.fail('FORBIDDEN', 'Faqat o''z xonangiz uchun');
  end if;
  if p_cost is null or p_cost < 0 then
    perform app_private.fail('INVALID', 'Narx noto''g''ri');
  end if;
  select lead_cost into v_old from public.rooms where id = p_room_id;
  update public.rooms set lead_cost = p_cost where id = p_room_id;
  perform app_private.audit('price_changed', 'rooms.lead_cost', p_room_id, jsonb_build_object('from', v_old, 'to', p_cost));
end
$$;

-- Phone search for lists (the phone column is closed; spec 7.7): ids of visible leads only.
create or replace function public.find_leads_by_phone(p_phone text) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select l.id from public.leads l join public.customers c on c.id = l.customer_id
  where c.phone_e164 = public.normalize_phone(p_phone) and public.lead_visible(l.room_id, l.assigned_to)
$$;

-- Lead card ---------------------------------------------------------------------------

create or replace function public.lock_lead(p_lead_id uuid, p_force boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := public.current_app_role();
  l public.leads;
  holder text;
begin
  select * into l from public.leads where id = p_lead_id;
  if not found or not public.lead_visible(l.room_id, l.assigned_to) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  if r = 'director' then
    return jsonb_build_object('ok', true, 'readonly', true);
  end if;
  if l.locked_by is not null and l.locked_by <> auth.uid() and l.locked_until > now() then
    select full_name into holder from public.profiles where id = l.locked_by;
    if not (p_force and r in ('manager', 'admin')) then
      return jsonb_build_object('ok', false, 'holder', holder, 'until', l.locked_until);
    end if;
    perform app_private.event(p_lead_id, 'lock_override', jsonb_build_object('holder', l.locked_by));
  end if;
  update public.leads set locked_by = auth.uid(), locked_until = now() + interval '2 minutes' where id = p_lead_id;
  return jsonb_build_object('ok', true);
end
$$;

create or replace function public.unlock_lead(p_lead_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.leads set locked_by = null, locked_until = null where id = p_lead_id and locked_by = auth.uid();
$$;

create or replace function public.get_full_phone(p_lead_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  v text;
begin
  select c.phone_e164 into v
  from public.leads l join public.customers c on c.id = l.customer_id
  where l.id = p_lead_id and public.lead_visible(l.room_id, l.assigned_to);
  return v;
end
$$;

create or replace function public.log_call_attempt(p_lead_id uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, null);
  v int;
begin
  update public.leads
  set attempts_count = attempts_count + 1, first_attempt_at = coalesce(first_attempt_at, now()), last_attempt_at = now()
  where id = l.id returning attempts_count into v;
  perform app_private.event(l.id, 'call_attempt', jsonb_build_object('n', v));
  perform app_private.bump(l.id);
  return v;
end
$$;

create or replace function public.update_lead_fields(p_lead_id uuid, p_fields jsonb, p_version int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, p_version);
  k text;
  changes jsonb := '{}'::jsonb;
  allowed text[] := array['full_name', 'region_id', 'district_id', 'street_address', 'landmark', 'product_interest', 'ord_number'];
  v_region uuid;
  v_district uuid;
begin
  for k in select jsonb_object_keys(p_fields) loop
    if not (k = any (allowed)) then
      perform app_private.fail('INVALID', 'Maydon o''zgartirib bo''lmaydi: ' || k);
    end if;
  end loop;
  v_region := coalesce(nullif(p_fields ->> 'region_id', '')::uuid, case when p_fields ? 'region_id' then null else l.region_id end);
  v_district := coalesce(nullif(p_fields ->> 'district_id', '')::uuid, case when p_fields ? 'district_id' then null else l.district_id end);
  if p_fields ? 'region_id' and not p_fields ? 'district_id' and v_region is distinct from l.region_id then
    v_district := null;
  end if;
  if v_district is not null and not exists (select 1 from public.districts where id = v_district and region_id = v_region) then
    perform app_private.fail('INVALID', 'Tuman viloyatga mos emas');
  end if;
  update public.leads set
    full_name = case when p_fields ? 'full_name' then nullif(trim(p_fields ->> 'full_name'), '') else full_name end,
    region_id = v_region,
    district_id = v_district,
    street_address = case when p_fields ? 'street_address' then nullif(trim(p_fields ->> 'street_address'), '') else street_address end,
    landmark = case when p_fields ? 'landmark' then nullif(trim(p_fields ->> 'landmark'), '') else landmark end,
    product_interest = case when p_fields ? 'product_interest' then nullif(trim(p_fields ->> 'product_interest'), '') else product_interest end,
    ord_number = case when p_fields ? 'ord_number' then nullif(upper(trim(p_fields ->> 'ord_number')), '') else ord_number end
  where id = l.id;
  for k in select jsonb_object_keys(p_fields) loop
    changes := changes || jsonb_build_object(k, p_fields -> k);
  end loop;
  perform app_private.event(l.id, 'field_changed', changes);
  return app_private.bump(l.id);
end
$$;

-- Cart (spec 4.1 lead_items, D-24).
create or replace function public.set_cart_item(
  p_lead_id uuid, p_product_id uuid, p_qty int, p_price_kind public.price_kind, p_manual_price bigint, p_version int
) returns int language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, p_version);
  p public.products;
  old public.lead_items;
  v_price bigint;
begin
  if l.stage in ('ordered', 'lost') then
    perform app_private.fail('STAGE_CLOSED', 'Yopilgan lidning savatini o''zgartirib bo''lmaydi');
  end if;
  select * into p from public.products where id = p_product_id;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Mahsulot topilmadi');
  end if;
  select * into old from public.lead_items where lead_id = l.id and product_id = p_product_id;

  if coalesce(p_qty, 0) <= 0 then
    delete from public.lead_items where lead_id = l.id and product_id = p_product_id;
    perform app_private.event(l.id, 'cart_changed', jsonb_build_object('product', p.name, 'qty', 0));
    return app_private.bump(l.id);
  end if;
  if not p.is_active and old.id is null then
    perform app_private.fail('INVALID', 'Mahsulot sotuvda emas');
  end if;
  if p_price_kind is null then
    perform app_private.fail('PRICE_KIND_REQUIRED', 'Narx turini tanlang');
  end if;
  v_price := case p_price_kind
    when 'lead' then p.price_lead
    when 'standard' then p.price_standard
    when 'base' then p.price_base
    else p_manual_price
  end;
  if v_price is null or v_price < p.min_price then
    perform app_private.fail('PRICE_TOO_LOW',
      'Narx eng past narxdan (' || replace(to_char(p.min_price, 'FM999,999,999,999'), ',', ' ') || ' so''m) kam bo''lishi mumkin emas');
  end if;
  insert into public.lead_items (lead_id, product_id, qty, price_kind, unit_price)
  values (l.id, p_product_id, p_qty, p_price_kind, v_price)
  on conflict (lead_id, product_id) do update set qty = excluded.qty, price_kind = excluded.price_kind, unit_price = excluded.unit_price;
  if old.id is not null and (old.unit_price <> v_price or old.price_kind <> p_price_kind) then
    perform app_private.event(l.id, 'price_changed', jsonb_build_object(
      'product', p.name, 'from', old.unit_price, 'to', v_price, 'from_kind', old.price_kind, 'kind', p_price_kind));
  end if;
  if old.id is null or old.qty <> p_qty then
    perform app_private.event(l.id, 'cart_changed', jsonb_build_object('product', p.name, 'qty', p_qty, 'kind', p_price_kind, 'price', v_price));
  end if;
  return app_private.bump(l.id);
end
$$;

-- Stage machine (spec 5.2) --------------------------------------------------------------

create or replace function public.change_stage(p_lead_id uuid, p_to public.lead_stage, p_payload jsonb, p_version int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, p_version);
  pl jsonb := coalesce(p_payload, '{}'::jsonb);
  v_shift public.shift_kind;
  v_due timestamptz;
  v_missing text[] := '{}';
  v_total bigint;
  v_kind public.lost_kind;
  v_reason public.refuse_reasons;
  v_note text := nullif(trim(coalesce(pl ->> 'note', '')), '');
  v_pattern text := coalesce(app_private.setting('ord_pattern') #>> '{}', '^ORD-\d{3,}$');
  v_ord text;
  v_dup public.leads;
  v_manager uuid;
  v_from public.lead_stage := l.stage;
begin
  select shift into v_shift from public.profiles where id = l.assigned_to;

  -- Closed leads: only "Qayta ochish" of a lost lead (A06, D-25).
  if l.stage in ('ordered', 'lost') then
    if l.stage = 'lost' and p_to = 'no_answer' and coalesce((pl ->> 'reopen')::boolean, false) then
      if length(coalesce(v_note, '')) < 3 then
        perform app_private.fail('REASON_REQUIRED', 'Qayta ochish sababini yozing');
      end if;
      update public.leads set stage = 'no_answer', lost_kind = null, refuse_reason_id = null, lost_note = null,
        duplicate_of = null, closed_at = null, no_answer_started_at = now()
      where id = l.id;
      perform app_private.add_task(l.id, 'retry', now() + interval '15 minutes', l.assigned_to, null);
      perform app_private.event(l.id, 'reopened', jsonb_build_object('from', l.stage, 'lost_kind', l.lost_kind, 'reason', v_note));
      return app_private.bump(l.id);
    end if;
    perform app_private.fail('STAGE_CLOSED', 'Yopilgan lidning etapini o''zgartirib bo''lmaydi');
  end if;

  if p_to = 'new' then
    perform app_private.fail('INVALID', '"Yangi" etapiga qaytarib bo''lmaydi');
  end if;
  if l.assigned_to is null and p_to in ('no_answer', 'callback', 'ordered') then
    perform app_private.fail('NOT_ASSIGNED', 'Avval lidni operatorga biriktiring');
  end if;

  if p_to = 'no_answer' then
    update public.leads set
      stage = 'no_answer',
      no_answer_count = no_answer_count + 1,
      no_answer_started_at = coalesce(no_answer_started_at, now()),
      attempts_count = attempts_count + case when last_attempt_at is null or last_attempt_at < now() - interval '15 minutes' then 1 else 0 end,
      first_attempt_at = coalesce(first_attempt_at, now()),
      last_attempt_at = case when last_attempt_at is null or last_attempt_at < now() - interval '15 minutes' then now() else last_attempt_at end
    where id = l.id returning * into l;
    perform app_private.cancel_open_tasks(l.id, true);
    v_due := public.next_retry_at(l.no_answer_count, now(), v_shift);
    perform app_private.add_task(l.id, 'retry', v_due, l.assigned_to, null);
    perform app_private.event(l.id, 'stage_changed', jsonb_build_object('from', v_from, 'to', 'no_answer',
      'attempt', l.no_answer_count, 'next_at', v_due));

  elsif p_to = 'callback' then
    v_due := nullif(pl ->> 'due_at', '')::timestamptz;
    if v_due is null or v_due <= now() then
      perform app_private.fail('CALLBACK_DUE_REQUIRED', 'Avval kun va soatni tanlang');
    end if;
    perform app_private.cancel_open_tasks(l.id, true);
    update public.leads set stage = 'callback' where id = l.id;
    perform app_private.add_task(l.id, 'callback', v_due, l.assigned_to, v_note);
    perform app_private.event(l.id, 'stage_changed', jsonb_build_object('from', l.stage, 'to', 'callback', 'due_at', v_due, 'note', v_note));

  elsif p_to = 'ordered' then
    -- Missing fields may be filled in the same dialog (spec 5.3, AC-34).
    update public.leads set
      street_address = coalesce(nullif(trim(pl ->> 'street_address'), ''), street_address),
      landmark = coalesce(nullif(trim(pl ->> 'landmark'), ''), landmark),
      ord_number = coalesce(nullif(upper(trim(pl ->> 'ord_number')), ''), ord_number)
    where id = l.id returning * into l;
    v_ord := l.ord_number;
    if nullif(trim(coalesce(l.full_name, '')), '') is null then v_missing := array_append(v_missing, 'ism'); end if;
    if l.phone_invalid or not exists (select 1 from public.customers c where c.id = l.customer_id and c.phone_e164 is not null) then
      v_missing := array_append(v_missing, 'to''g''ri telefon');
    end if;
    if l.region_id is null then v_missing := array_append(v_missing, 'viloyat'); end if;
    if l.district_id is null then v_missing := array_append(v_missing, 'tuman'); end if;
    if l.street_address is null then v_missing := array_append(v_missing, 'ko''cha/uy'); end if;
    if not exists (select 1 from public.lead_items where lead_id = l.id) then v_missing := array_append(v_missing, 'savat'); end if;
    if v_ord is null or v_ord !~ v_pattern then v_missing := array_append(v_missing, 'ORD raqami'); end if;
    if array_length(v_missing, 1) > 0 then
      perform app_private.fail('ORDER_INCOMPLETE', 'Yetishmayapti: ' || array_to_string(v_missing, ', '));
    end if;
    select sum(qty * unit_price) into v_total from public.lead_items where lead_id = l.id;
    perform app_private.cancel_open_tasks(l.id, false);
    update public.leads set stage = 'ordered', order_total = v_total, order_review = 'pending', closed_at = now()
    where id = l.id;
    perform app_private.event(l.id, 'ord_set', jsonb_build_object('ord', v_ord));
    perform app_private.event(l.id, 'stage_changed', jsonb_build_object('from', v_from, 'to', 'ordered', 'total', v_total));
    select manager_id into v_manager from public.rooms where id = l.room_id;
    perform app_private.notify(v_manager, 'order_pending', l.id, jsonb_build_object('total', v_total, 'ord', v_ord));

  elsif p_to = 'lost' then
    v_kind := nullif(pl ->> 'lost_kind', '')::public.lost_kind;
    if v_kind is null then
      perform app_private.fail('LOST_KIND_REQUIRED', 'Yopish turini tanlang');
    end if;
    if v_kind = 'refused' then
      select * into v_reason from public.refuse_reasons where id = nullif(pl ->> 'refuse_reason_id', '')::uuid;
      if not found then
        perform app_private.fail('REASON_REQUIRED', 'Sababni tanlang');
      end if;
      if v_reason.requires_note and length(coalesce(v_note, '')) < 3 then
        perform app_private.fail('NOTE_REQUIRED', 'Sababni yozing (kamida 3 belgi)');
      end if;
    elsif v_kind in ('unreachable', 'spam') then
      if l.attempts_count < 1 then
        perform app_private.fail('ATTEMPT_REQUIRED', 'Kamida bitta qo''ng''iroq urinishi kerak');
      end if;
    elsif v_kind = 'duplicate' then
      select * into v_dup from public.leads where id = nullif(pl ->> 'duplicate_of', '')::uuid;
      if not found or v_dup.customer_id <> l.customer_id or v_dup.id = l.id then
        perform app_private.fail('DUPLICATE_INVALID', 'Shu mijozning boshqa lidini tanlang');
      end if;
    end if;
    perform app_private.cancel_open_tasks(l.id, false);
    update public.leads set stage = 'lost', lost_kind = v_kind,
      refuse_reason_id = case when v_kind = 'refused' then v_reason.id end,
      lost_note = v_note,
      duplicate_of = case when v_kind = 'duplicate' then v_dup.id end,
      closed_at = now()
    where id = l.id;
    perform app_private.event(l.id, 'stage_changed', jsonb_build_object('from', v_from, 'to', 'lost', 'lost_kind', v_kind,
      'reason', v_reason.name, 'note', v_note, 'duplicate_of', v_dup.id));
  end if;

  return app_private.bump(l.id);
end
$$;

-- Order confirmation (D-25).
create or replace function public.review_order(p_lead_id uuid, p_decision text, p_payload jsonb, p_version int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  l public.leads := app_private.lead_for_change(p_lead_id, p_version, true);
  pl jsonb := coalesce(p_payload, '{}'::jsonb);
  v_reason text := nullif(trim(coalesce(pl ->> 'reason', '')), '');
  v_due timestamptz := nullif(pl ->> 'due_at', '')::timestamptz;
begin
  if r = 'manager' and l.room_id is distinct from public.current_room_id() then
    perform app_private.fail('FORBIDDEN', 'Bu lid sizning xonangizda emas');
  end if;
  if l.stage <> 'ordered' or l.order_review <> 'pending' then
    perform app_private.fail('ORDER_NOT_PENDING', 'Bu buyurtma tasdiq kutmayapti');
  end if;
  if p_decision = 'confirm' then
    update public.leads set order_review = 'confirmed', reviewed_by = auth.uid(), reviewed_at = now() where id = l.id;
    perform app_private.event(l.id, 'order_confirmed', jsonb_build_object('total', l.order_total, 'ord', l.ord_number));
  elsif p_decision = 'reject' then
    if length(coalesce(v_reason, '')) < 3 then
      perform app_private.fail('REJECT_REASON_REQUIRED', 'Qaytarish sababini yozing');
    end if;
    if v_due is null or v_due <= now() then
      perform app_private.fail('CALLBACK_DUE_REQUIRED', 'Avval kun va soatni tanlang');
    end if;
    update public.leads set stage = 'callback', order_review = null, order_total = null, closed_at = null where id = l.id;
    perform app_private.add_task(l.id, 'callback', v_due, l.assigned_to, 'Buyurtma qaytarildi: ' || v_reason);
    perform app_private.event(l.id, 'order_rejected', jsonb_build_object('reason', v_reason, 'due_at', v_due));
    perform app_private.notify(l.assigned_to, 'order_rejected', l.id, jsonb_build_object('reason', v_reason));
  else
    perform app_private.fail('INVALID', 'Noma''lum qaror');
  end if;
  return app_private.bump(l.id);
end
$$;

-- Tasks (spec 4.1, 7.4) ------------------------------------------------------------------

create or replace function public.create_task(p_lead_id uuid, p_kind public.task_kind, p_due_at timestamptz, p_assignee uuid, p_note text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, null);
  v uuid;
begin
  if p_due_at is null or p_due_at <= now() - interval '1 minute' then
    perform app_private.fail('DUE_REQUIRED', 'Vaqtni tanlang');
  end if;
  if l.stage in ('ordered', 'lost') and p_kind in ('callback', 'retry') then
    perform app_private.fail('STAGE_CLOSED', 'Yopilgan lidga qo''ng''iroq vazifasi qo''yib bo''lmaydi');
  end if;
  if p_kind in ('callback', 'retry') then
    perform app_private.cancel_open_tasks(l.id, true);
  end if;
  v := app_private.add_task(l.id, p_kind, p_due_at, coalesce(p_assignee, l.assigned_to, auth.uid()), p_note);
  perform app_private.bump(l.id);
  return v;
end
$$;

create or replace function public.complete_task(p_task_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  l public.leads;
begin
  select * into t from public.tasks where id = p_task_id for update;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Vazifa topilmadi');
  end if;
  l := app_private.lead_for_change(t.lead_id, null, true);
  if t.status <> 'open' then
    return;
  end if;
  update public.tasks set status = 'done', done_at = now() where id = t.id;
  perform app_private.event(t.lead_id, 'task_done', jsonb_build_object('task_id', t.id, 'kind', t.kind));
  perform app_private.bump(t.lead_id);
end
$$;

create or replace function public.move_task(p_task_id uuid, p_due_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  t public.tasks;
  l public.leads;
begin
  select * into t from public.tasks where id = p_task_id for update;
  if not found or t.status <> 'open' then
    perform app_private.fail('NOT_FOUND', 'Vazifa topilmadi');
  end if;
  l := app_private.lead_for_change(t.lead_id, null);
  if p_due_at is null or p_due_at <= now() then
    perform app_private.fail('DUE_REQUIRED', 'Kelajakdagi vaqtni tanlang');
  end if;
  update public.tasks set due_at = p_due_at, due_notified_at = null, overdue_escalated_at = null where id = t.id;
  perform app_private.event(t.lead_id, 'task_moved', jsonb_build_object('task_id', t.id, 'from', t.due_at, 'to', p_due_at));
  perform app_private.bump(t.lead_id);
end
$$;

-- Hour load for the callback picker (spec 5.3): open tasks of the assignee per local hour on a date.
create or replace function public.operator_hour_load(p_lead_id uuid, p_date date)
returns table (h int, cnt int) language plpgsql stable security definer set search_path = '' as $$
declare
  v_op uuid;
  tz text := app_private.tz();
begin
  select assigned_to into v_op from public.leads l where l.id = p_lead_id and public.lead_visible(l.room_id, l.assigned_to);
  return query
    select extract(hour from (t.due_at at time zone tz))::int, count(*)::int
    from public.tasks t
    where t.assignee_id = v_op and t.status = 'open' and (t.due_at at time zone tz)::date = p_date
    group by 1;
end
$$;

-- Chat (spec 6.7) ------------------------------------------------------------------------

create or replace function public.post_message(p_lead_id uuid, p_body text, p_mentions uuid[]) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  l public.leads := app_private.lead_for_change(p_lead_id, null, true);
  v uuid;
  m uuid;
  v_body text := trim(coalesce(p_body, ''));
  v_mentions uuid[] := coalesce(p_mentions, '{}');
begin
  if length(v_body) = 0 or length(v_body) > 2000 then
    perform app_private.fail('INVALID', 'Xabar 1–2000 belgi bo''lishi kerak');
  end if;
  insert into public.messages (lead_id, author_id, body, mentions) values (l.id, auth.uid(), v_body, v_mentions)
  returning id into v;
  foreach m in array v_mentions loop
    perform app_private.notify(m, 'mention', l.id, jsonb_build_object('message_id', v, 'excerpt', left(v_body, 140)));
  end loop;
  if l.assigned_to is not null and not (l.assigned_to = any (v_mentions)) then
    perform app_private.notify(l.assigned_to, 'lead_message', l.id, jsonb_build_object('message_id', v, 'excerpt', left(v_body, 140)));
  end if;
  update public.leads set last_activity_at = now() where id = l.id;
  return v;
end
$$;

create or replace function public.mark_notifications_read(p_ids uuid[]) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any (p_ids));
$$;

-- Admin ---------------------------------------------------------------------------------

create or replace function public.admin_save_product(
  p_id uuid, p_name text, p_color text, p_list bigint, p_lead bigint, p_standard bigint, p_base bigint, p_min bigint,
  p_sort int, p_active boolean
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
  old public.products;
begin
  perform app_private.require_role('admin');
  if p_min > least(p_lead, p_standard, p_base) then
    perform app_private.fail('INVALID', 'Eng past narx boshqa narxlardan katta bo''lishi mumkin emas');
  end if;
  if v is null then
    insert into public.products (name, color, list_price, price_lead, price_standard, price_base, min_price, sort, is_active)
    values (trim(p_name), coalesce(p_color, '#6D4AFF'), p_list, p_lead, p_standard, p_base, p_min, coalesce(p_sort, 0), coalesce(p_active, true))
    returning id into v;
    perform app_private.audit('settings_changed', 'products', v, jsonb_build_object('created', trim(p_name)));
  else
    select * into old from public.products where id = v;
    update public.products set name = trim(p_name), color = coalesce(p_color, color), list_price = p_list, price_lead = p_lead,
      price_standard = p_standard, price_base = p_base, min_price = p_min, sort = coalesce(p_sort, sort), is_active = coalesce(p_active, is_active)
    where id = v;
    perform app_private.audit('price_changed', 'products', v, jsonb_build_object(
      'from', jsonb_build_object('list', old.list_price, 'lead', old.price_lead, 'standard', old.price_standard, 'base', old.price_base, 'min', old.min_price),
      'to', jsonb_build_object('list', p_list, 'lead', p_lead, 'standard', p_standard, 'base', p_base, 'min', p_min)));
  end if;
  return v;
end
$$;

create or replace function public.admin_save_room(p_id uuid, p_name text, p_manager uuid, p_is_pilot boolean, p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
begin
  perform app_private.require_role('admin');
  if v is null then
    insert into public.rooms (name, manager_id, is_pilot, is_active) values (trim(p_name), p_manager, coalesce(p_is_pilot, false), coalesce(p_active, true))
    returning id into v;
  else
    update public.rooms set name = trim(p_name), manager_id = p_manager, is_pilot = coalesce(p_is_pilot, is_pilot), is_active = coalesce(p_active, is_active)
    where id = v;
  end if;
  perform app_private.audit('settings_changed', 'rooms', v, jsonb_build_object('name', p_name, 'manager', p_manager));
  return v;
end
$$;

create or replace function public.admin_save_profile(
  p_id uuid, p_full_name text, p_phone text, p_role public.app_role, p_room uuid, p_shift public.shift_kind,
  p_active boolean, p_password_hash text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
  v_phone text := public.normalize_phone(p_phone);
  old public.profiles;
begin
  perform app_private.require_role('admin');
  if v_phone is null then
    perform app_private.fail('PHONE_INVALID', 'Telefon raqami noto''g''ri');
  end if;
  if v is null then
    if p_password_hash is null then
      perform app_private.fail('INVALID', 'Vaqtinchalik parol kerak');
    end if;
    insert into public.profiles (full_name, phone_e164, role, room_id, shift, is_active, must_change_password)
    values (trim(p_full_name), v_phone, p_role, p_room, case when p_role = 'operator' then p_shift end, coalesce(p_active, true), true)
    returning id into v;
    insert into app_private.credentials (profile_id, password_hash) values (v, p_password_hash);
    perform app_private.audit('user_created', 'profiles', v, jsonb_build_object('role', p_role, 'room', p_room));
  else
    select * into old from public.profiles where id = v;
    update public.profiles set full_name = trim(p_full_name), phone_e164 = v_phone, role = p_role, room_id = p_room,
      shift = case when p_role = 'operator' then p_shift end, is_active = coalesce(p_active, is_active),
      work_status = case when coalesce(p_active, is_active) then work_status else 'day_closed' end
    where id = v;
    if old.role is distinct from p_role then
      perform app_private.audit('role_changed', 'profiles', v, jsonb_build_object('from', old.role, 'to', p_role));
    end if;
    if old.is_active and not coalesce(p_active, true) then
      perform app_private.audit('user_deactivated', 'profiles', v, '{}'::jsonb);
    end if;
    if p_password_hash is not null then
      insert into app_private.credentials (profile_id, password_hash) values (v, p_password_hash)
      on conflict (profile_id) do update set password_hash = excluded.password_hash, updated_at = now();
      update public.profiles set must_change_password = true where id = v;
      perform app_private.audit('settings_changed', 'profiles.password_reset', v, '{}'::jsonb);
    end if;
    perform app_private.audit('settings_changed', 'profiles', v, jsonb_build_object('room', p_room, 'shift', p_shift));
  end if;
  return v;
end
$$;

create or replace function public.admin_create_source(
  p_name text, p_kind public.source_kind, p_room uuid, p_public_key text, p_secret_hash text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid;
begin
  perform app_private.require_role('admin');
  insert into public.sources (name, kind, room_id, public_key, secret_hash)
  values (trim(p_name), p_kind, p_room, p_public_key, p_secret_hash) returning id into v;
  perform app_private.audit('source_created', 'sources', v, jsonb_build_object('name', p_name, 'room', p_room));
  return v;
end
$$;

create or replace function public.admin_update_source(p_id uuid, p_room uuid, p_active boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_role('admin');
  update public.sources set room_id = p_room, is_active = p_active where id = p_id;
  perform app_private.audit('settings_changed', 'sources', p_id, jsonb_build_object('room', p_room, 'active', p_active));
end
$$;

create or replace function public.admin_save_reason(p_id uuid, p_name text, p_requires_note boolean, p_sort int, p_active boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v uuid := p_id;
begin
  perform app_private.require_role('admin');
  if v is null then
    insert into public.refuse_reasons (name, requires_note, sort, is_active)
    values (trim(p_name), coalesce(p_requires_note, false), coalesce(p_sort, 0), coalesce(p_active, true)) returning id into v;
  else
    update public.refuse_reasons set name = trim(p_name), requires_note = coalesce(p_requires_note, requires_note),
      sort = coalesce(p_sort, sort), is_active = coalesce(p_active, is_active) where id = v;
  end if;
  perform app_private.audit('settings_changed', 'refuse_reasons', v, jsonb_build_object('name', p_name));
  return v;
end
$$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_role('admin');
  if p_key not in ('no_answer_schedule', 'no_answer_max_days', 'shifts', 'callback_overdue_days', 'ord_pattern') then
    perform app_private.fail('INVALID', 'Noma''lum sozlama');
  end if;
  update public.app_settings set value = p_value, updated_at = now() where key = p_key;
  perform app_private.audit('settings_changed', 'app_settings', null, jsonb_build_object('key', p_key, 'value', p_value));
end
$$;

create or replace function public.log_export(p_kind text, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_role('admin');
  perform app_private.audit('export', p_kind, null, jsonb_build_object('rows', p_rows));
end
$$;

-- Auth (server only) ----------------------------------------------------------------------

create or replace function app_private.login_lookup(p_phone text)
returns table (id uuid, password_hash text, is_active boolean, must_change_password boolean, role public.app_role)
language sql stable security definer set search_path = '' as $$
  select p.id, c.password_hash, p.is_active, p.must_change_password, p.role
  from public.profiles p join app_private.credentials c on c.profile_id = p.id
  where p.phone_e164 = public.normalize_phone(p_phone)
$$;

create or replace function app_private.set_password(p_profile uuid, p_hash text) returns void
language sql security definer set search_path = '' as $$
  update app_private.credentials set password_hash = p_hash, updated_at = now() where profile_id = p_profile;
  update public.profiles set must_change_password = false where id = p_profile;
$$;

-- Scheduled jobs (spec 6.3, 6.4). pg_cron where available; the app also calls run_jobs() lazily.
create or replace function public.run_jobs() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  n_due int := 0;
  n_overdue int := 0;
  n_closed int := 0;
  t record;
  l record;
  v_days int := coalesce((app_private.setting('callback_overdue_days') #>> '{}')::int, 3);
  v_max int := coalesce((app_private.setting('no_answer_max_days') #>> '{}')::int, 5);
begin
  for t in
    update public.tasks set due_notified_at = now()
    where status = 'open' and due_at <= now() and due_notified_at is null
    returning id, lead_id, assignee_id, kind, due_at
  loop
    insert into public.notifications (user_id, kind, lead_id, payload)
    values (t.assignee_id, 'task_due', t.lead_id, jsonb_build_object('task_id', t.id, 'kind', t.kind, 'due_at', t.due_at));
    n_due := n_due + 1;
  end loop;

  for t in
    update public.tasks tk set overdue_escalated_at = now()
    from public.leads ld
    where tk.lead_id = ld.id and tk.status = 'open' and tk.kind = 'callback'
      and tk.due_at < now() - make_interval(days => v_days) and tk.overdue_escalated_at is null
    returning tk.id, tk.lead_id, tk.due_at, ld.room_id
  loop
    insert into public.notifications (user_id, kind, lead_id, payload)
    select r.manager_id, 'callback_overdue', t.lead_id, jsonb_build_object('task_id', t.id, 'due_at', t.due_at)
    from public.rooms r where r.id = t.room_id and r.manager_id is not null;
    n_overdue := n_overdue + 1;
  end loop;

  for l in
    select id from public.leads
    where stage = 'no_answer' and no_answer_started_at < now() - make_interval(days => v_max)
    for update skip locked
  loop
    perform app_private.cancel_open_tasks(l.id, false);
    update public.leads set stage = 'lost', lost_kind = 'unreachable', closed_at = now(),
      lost_note = 'Avtomatik: ' || v_max || ' kun ichida bog''lanib bo''lmadi'
    where id = l.id;
    insert into public.lead_events (lead_id, actor_id, kind, data)
    values (l.id, null, 'stage_changed', jsonb_build_object('to', 'lost', 'lost_kind', 'unreachable', 'auto', true, 'days', v_max));
    perform app_private.bump(l.id);
    n_closed := n_closed + 1;
  end loop;

  return jsonb_build_object('due', n_due, 'overdue', n_overdue, 'auto_closed', n_closed);
end
$$;

-- Grants: everything closed, then open what authenticated may call. -------------------------

revoke execute on all functions in schema public from public;
revoke execute on all functions in schema app_private from public;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.ingest_application(text, text, jsonb) from authenticated;
revoke execute on function public.run_jobs() from authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on all functions in schema public from anon';
    execute 'revoke execute on all functions in schema app_private from anon';
  end if;
end
$$;
