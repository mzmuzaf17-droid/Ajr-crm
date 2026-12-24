-- U31 (docs/loyiha.md 15): talk inside the card. "@" mentions, replies, and the "Chat" list of messages for me.
-- Whoever is mentioned (any room) may open that one card and answer in it; the client's data and stage stay with the owner.

alter table public.lead_events add column reply_to bigint references public.lead_events (id) on delete set null;

-- One row per person a note is meant for: mentioned with "@", or the author of the note being answered.
create table public.note_mentions (
  event_id bigint not null references public.lead_events (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  primary key (event_id, user_id)
);
create index note_mentions_user_idx on public.note_mentions (user_id, lead_id, event_id desc);
alter table public.note_mentions enable row level security;
create policy note_mentions_read on public.note_mentions for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.note_mentions from public, anon, authenticated;
grant select on public.note_mentions to authenticated;

create function public.invited_to_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_app_role() is not null
    and exists (select 1 from public.note_mentions where user_id = auth.uid() and lead_id = p_lead)
$$;

-- The card being opened (the server sets app.open_lead for that one request), only if the reader is invited to it.
-- Lists never set it, so an invited colleague's own board, totals and tasks do not change.
create function public.open_lead_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select l.id from public.leads l
  where l.id = nullif(current_setting('app.open_lead', true), '')::uuid and public.invited_to_lead(l.id)
$$;
create function public.open_customer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select customer_id from public.leads where id = public.open_lead_id()
$$;
revoke execute on function public.invited_to_lead(uuid), public.open_lead_id(), public.open_customer_id() from public, anon;
grant execute on function public.invited_to_lead(uuid), public.open_lead_id(), public.open_customer_id() to authenticated;

create policy leads_invited on public.leads for select to authenticated using (id = (select public.open_lead_id()));
create policy customers_invited on public.customers for select to authenticated using (id = (select public.open_customer_id()));
create policy customer_contacts_invited on public.customer_contacts for select to authenticated
  using (customer_id = (select public.open_customer_id()));
create policy customer_profile_invited on public.customer_profile for select to authenticated
  using (customer_id = (select public.open_customer_id()));
create policy lead_events_invited on public.lead_events for select to authenticated using (lead_id = (select public.open_lead_id()));
create policy tasks_invited on public.tasks for select to authenticated using (lead_id = (select public.open_lead_id()));
create policy calls_invited on public.calls for select to authenticated using (lead_id = (select public.open_lead_id()));
create policy orders_invited on public.orders for select to authenticated using (lead_id = (select public.open_lead_id()));
create policy order_items_invited on public.order_items for select to authenticated using (
  order_id in (select o.id from public.orders o where o.lead_id = (select public.open_lead_id()))
);

-- Name and role of a colleague from another room, for the history (users itself stays closed: login, extension).
create function public.staff_name(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select full_name from public.users where id = p_user and public.current_app_role() is not null
$$;
create function public.staff_role(p_user uuid) returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.users where id = p_user and public.current_app_role() is not null
$$;
-- Everyone who can be mentioned with "@": two people with one name are told apart by the ROP of their room.
create function public.staff_list() returns table (id uuid, name text, role public.app_role, rop text, my_room boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  return query
    select s.id, s.full_name, s.role,
      case when s.role = 'operator' then (
        select r.full_name from public.users r
        where r.room_id = s.room_id and r.role = 'rop' and r.is_active order by r.created_at, r.id limit 1) end,
      coalesce(s.room_id = u.room_id, false)
    from public.users s where s.is_active
    order by coalesce(s.room_id = u.room_id, false) desc, s.full_name, s.id;
end
$$;
revoke execute on function public.staff_name(uuid), public.staff_role(uuid), public.staff_list() from public, anon;
grant execute on function public.staff_name(uuid), public.staff_role(uuid), public.staff_list() to authenticated;

create or replace view public.v_lead_events with (security_invoker = true) as
select e.id, e.lead_id, e.kind, e.from_stage, e.to_stage, e.note, e.data, e.created_at, e.actor_id,
  coalesce(u.full_name, public.staff_name(e.actor_id)) as actor_name,
  e.pinned_at, coalesce(u.role, public.staff_role(e.actor_id)) as actor_role, e.reply_to
from public.lead_events e
left join public.users u on u.id = e.actor_id;

-- p: {reply_to?, mentions?: [{id, tag}]}. Returns the new note. The two-argument call works as before.
drop function public.add_note(uuid, text);
create function public.add_note(p_lead uuid, p_note text, p jsonb default '{}'::jsonb) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_reply bigint := nullif(p ->> 'reply_to', '')::bigint;
  v_author uuid;
  v_tags jsonb;
  v_id bigint;
begin
  perform 1 from public.leads where id = p_lead for update;
  if not found or not (public.can_see_lead(p_lead) or public.invited_to_lead(p_lead)) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  if v_note is null then
    perform app_private.fail('NOTE_REQUIRED', 'Izoh yozing');
  end if;
  if length(v_note) > 2000 then
    perform app_private.fail('NOTE_LONG', 'Izoh 2000 belgidan oshmasin');
  end if;
  if v_reply is not null then
    select actor_id into v_author from public.lead_events where id = v_reply and lead_id = p_lead;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Javob berilayotgan yozuv topilmadi');
    end if;
  end if;
  -- Only active colleagues whose "@tag" really stands in the text.
  select jsonb_agg(jsonb_build_object('id', t.id, 'tag', t.tag)) into v_tags from (
    select distinct on (s.id) s.id, m ->> 'tag' as tag
    from jsonb_array_elements(case when jsonb_typeof(p -> 'mentions') = 'array' then p -> 'mentions' else '[]'::jsonb end) m
    join public.users s on s.id = nullif(m ->> 'id', '')::uuid and s.is_active and s.id <> u.id
    where length(m ->> 'tag') between 1 and 120 and position('@' || (m ->> 'tag') in v_note) > 0
    order by s.id limit 20
  ) t;

  insert into public.lead_events (lead_id, actor_id, kind, note, data, reply_to)
  values (p_lead, u.id, 'note', v_note, case when v_tags is not null then jsonb_build_object('mentions', v_tags) end, v_reply)
  returning id into v_id;
  insert into public.note_mentions (event_id, user_id, lead_id)
  select v_id, s.id, p_lead from public.users s
  where s.is_active and s.id <> u.id
    and (s.id = v_author or s.id in (select (m ->> 'id')::uuid from jsonb_array_elements(coalesce(v_tags, '[]'::jsonb)) m));
  update public.leads set updated_at = now() where id = p_lead;
  return v_id;
end
$$;

-- "Chat": the last message for me per client, unread first.
create function public.my_chat(p_limit int default 30)
returns table (lead_id uuid, customer text, event_id bigint, at timestamptz, actor_name text, actor_role public.app_role,
  note text, data jsonb, unread boolean, my_reply text)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  return query
    with last as (
      select m.lead_id, max(m.event_id) as event_id, bool_or(m.read_at is null) as unread
      from public.note_mentions m where m.user_id = u.id group by m.lead_id
    )
    select t.lead_id, c.full_name, t.event_id, e.created_at, a.full_name, a.role, e.note, e.data, t.unread,
      (select r.note from public.lead_events r
        where r.lead_id = t.lead_id and r.actor_id = u.id and r.kind = 'note' and r.id > t.event_id
        order by r.id desc limit 1)
    from last t
    join public.lead_events e on e.id = t.event_id
    join public.leads l on l.id = t.lead_id
    join public.customers c on c.id = l.customer_id
    left join public.users a on a.id = e.actor_id
    order by t.unread desc, e.created_at desc, e.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100);
end
$$;

create function public.mark_chat_read(p_lead uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  update public.note_mentions set read_at = now() where user_id = u.id and lead_id = p_lead and read_at is null;
end
$$;
revoke execute on function public.add_note(uuid, text, jsonb), public.my_chat(int), public.mark_chat_read(uuid) from public, anon;
grant execute on function public.add_note(uuid, text, jsonb), public.my_chat(int), public.mark_chat_read(uuid) to authenticated;

-- An invited colleague may need to call the client: copying the number is logged for them as well.
create or replace function public.log_phone_copy(p_lead uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if not (public.can_see_lead(p_lead) or public.invited_to_lead(p_lead)) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  perform app_private.event(p_lead, u.id, 'phone_viewed', null, null, null, jsonb_build_object('copy', true));
end
$$;
