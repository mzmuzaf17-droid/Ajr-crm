-- MVP step 8 (docs/loyiha.md 17): alerts.
-- 30 minutes: a new lead nobody has called within 30 minutes of arriving.
-- 3 days: a lead's call task still not done 3 days after its time.
-- The CRM bell counts both live (views, RLS). Telegram: the app takes each alert once (take_alerts)
-- and sends it to the room's ROPs (admins when the room has no ROP) who have a Telegram chat id.

alter table public.users add column telegram_chat_id text check (telegram_chat_id ~ '^-?[0-9]{3,20}$');
alter table public.leads add column response_alerted_at timestamptz;

-- Leads and tasks already late at release are not sent to Telegram all at once.
update public.leads set response_alerted_at = now()
where stage = 'new' and first_call_at is null and created_at < now() - interval '30 minutes';
update public.tasks set alerted_at = now()
where lead_id is not null and kind <> 'other' and done_at is null and canceled_at is null
  and due_at < now() - interval '3 days';

create or replace function public.admin_set_telegram(p_user uuid, p_chat text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v text := nullif(trim(coalesce(p_chat, '')), '');
begin
  if v is not null and v !~ '^-?[0-9]{3,20}$' then
    perform app_private.fail('BAD_CHAT', 'Telegram chat ID faqat raqamlardan iborat bo‘lsin');
  end if;
  update public.users set telegram_chat_id = v where id = p_user;
end $$;

revoke execute on function public.admin_set_telegram(uuid, text) from public, anon;
grant execute on function public.admin_set_telegram(uuid, text) to authenticated;

-- Server only (not granted to authenticated): marks each new alert once and returns one row per recipient.
create or replace function app_private.take_alerts()
returns table (kind text, lead_id uuid, chat_id text, operator_name text, room_name text, late_since timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with late as (
    update public.leads l set response_alerted_at = now()
    where l.stage = 'new' and l.pipeline = 'lidlar' and l.first_call_at is null and l.response_alerted_at is null
      and l.created_at < now() - interval '30 minutes'
    returning 'response'::text as kind, l.id as lead_id, l.room_id, l.owner_id, l.created_at as late_since
  ), stale as (
    update public.tasks t set alerted_at = now()
    from public.leads l
    where l.id = t.lead_id and t.kind <> 'other' and t.done_at is null and t.canceled_at is null
      and t.alerted_at is null and t.due_at < now() - interval '3 days'
    returning 'callback'::text as kind, l.id as lead_id, l.room_id, coalesce(t.assignee_id, l.owner_id) as owner_id, t.due_at as late_since
  ), a as (
    select * from late union all select * from stale
  )
  select a.kind, a.lead_id, u.telegram_chat_id, op.full_name, r.name, a.late_since
  from a
  left join public.users op on op.id = a.owner_id
  left join public.rooms r on r.id = a.room_id
  join public.users u on u.is_active and u.telegram_chat_id is not null and (
    (u.role = 'rop' and u.room_id = a.room_id)
    or (u.role = 'admin' and not exists (
      select 1 from public.users x where x.role = 'rop' and x.is_active and x.room_id = a.room_id))
  );
end $$;

revoke execute on function app_private.take_alerts() from public;
