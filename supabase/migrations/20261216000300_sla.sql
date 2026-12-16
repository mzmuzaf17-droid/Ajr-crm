-- Backend plan step 5: SLA limits as admin settings (were fixed 30 minutes / 3 days).
-- shortcut: limits count clock time, not work hours; add a work-hours calendar when night leads cause noise.

insert into public.settings (key, value) values ('sla_response_minutes', '30'), ('sla_callback_days', '3')
on conflict (key) do nothing;

-- Read by the bell (RLS: any app role reads settings) and by take_alerts.
create or replace function public.sla_limits()
returns table (response_minutes int, callback_days int)
language sql stable security invoker set search_path = '' as $$
  select coalesce((select (value #>> '{}')::int from public.settings where key = 'sla_response_minutes'), 30),
         coalesce((select (value #>> '{}')::int from public.settings where key = 'sla_callback_days'), 3)
$$;
revoke execute on function public.sla_limits() from public, anon;
grant execute on function public.sla_limits() to authenticated;

create or replace function public.admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v numeric;
begin
  if p_key not in ('pay_percent', 'bonus_step', 'bonus_amount', 'max_attempts', 'sla_response_minutes', 'sla_callback_days') then
    perform app_private.fail('BAD_SETTING', 'Bunday sozlama yo‘q');
  end if;
  if jsonb_typeof(p_value) <> 'number' or (p_value #>> '{}')::numeric <= 0 then
    perform app_private.fail('BAD_SETTING', 'Musbat son yozing');
  end if;
  v := (p_value #>> '{}')::numeric;
  if p_key like 'sla_%' and (v <> trunc(v) or v > case p_key when 'sla_response_minutes' then 1440 else 60 end) then
    perform app_private.fail('BAD_SETTING', 'Butun son yozing (daqiqa: 1–1440, kun: 1–60)');
  end if;
  update public.settings set value = p_value, updated_at = now() where key = p_key;
end
$$;

create or replace function app_private.take_alerts()
returns table (kind text, lead_id uuid, chat_id text, operator_name text, room_name text, late_since timestamptz)
language plpgsql security definer set search_path = '' as $$
declare
  s record := (select x from public.sla_limits() x);
begin
  return query
  with late as (
    update public.leads l set response_alerted_at = now()
    where l.stage = 'new' and l.pipeline = 'lidlar' and l.first_call_at is null and l.response_alerted_at is null
      and l.created_at < now() - s.response_minutes * interval '1 minute'
    returning 'response'::text as kind, l.id as lead_id, l.room_id, l.owner_id, l.created_at as late_since
  ), stale as (
    update public.tasks t set alerted_at = now()
    from public.leads l
    where l.id = t.lead_id and t.kind <> 'other' and t.done_at is null and t.canceled_at is null
      and t.alerted_at is null and t.due_at < now() - s.callback_days * interval '1 day'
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
