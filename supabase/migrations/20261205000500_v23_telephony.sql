-- D7: telephony (MicroSIP on the operator's PC + a SIP server / PBX).
-- Click to call: the card opens a sip:/tel:/callto: link (format set by admin).
-- Call result: the PBX posts to /api/telephony; log_call() stores it, writes it to the lead history
-- and marks an unanswered outgoing call as "Ko'tarmadi" for the caller's own new lead.

alter table public.users add column sip_ext text unique check (sip_ext ~ '^[0-9]{2,8}$');

insert into public.settings (key, value) values ('telephony', '{"scheme": "sip", "format": "plus"}')
on conflict (key) do nothing;

-- Webhook secrets kept out of every readable table (only the server connection reads them).
create table app_private.secrets (
  key text primary key,
  hash text not null,
  updated_at timestamptz not null default now()
);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  call_id text not null unique check (length(call_id) between 1 and 200),
  lead_id uuid references public.leads (id) on delete set null,
  user_id uuid references public.users (id),
  phone_e164 text,
  direction text not null default 'out' check (direction in ('in', 'out')),
  status text not null check (status in ('answered', 'no_answer', 'busy', 'failed')),
  duration_sec int not null default 0 check (duration_sec >= 0),
  recording_url text check (recording_url ~ '^https?://'),
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index calls_lead_idx on public.calls (lead_id);
create index calls_user_idx on public.calls (user_id, started_at);
alter table public.calls enable row level security;
create policy calls_read on public.calls for select to authenticated using (
  public.current_app_role() = 'admin'
  or user_id = auth.uid()
  or (lead_id is not null and public.can_see_lead(lead_id))
);
grant select on public.calls to authenticated;

create or replace function public.admin_set_extension(p_user uuid, p_ext text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v text := nullif(trim(coalesce(p_ext, '')), '');
begin
  if v is not null and v !~ '^[0-9]{2,8}$' then
    perform app_private.fail('BAD_EXT', 'Ichki raqam 2–8 ta raqamdan iborat bo‘lsin');
  end if;
  if v is not null and exists (select 1 from public.users where sip_ext = v and id <> p_user) then
    perform app_private.fail('BAD_EXT', 'Bu ichki raqam boshqa foydalanuvchida bor');
  end if;
  update public.users set sip_ext = v where id = p_user;
end $$;

create or replace function public.admin_set_telephony(p jsonb, p_secret_hash text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  if coalesce(p ->> 'scheme', '') not in ('sip', 'tel', 'callto') or coalesce(p ->> 'format', '') not in ('plus', '998', 'local9', 'local0') then
    perform app_private.fail('BAD_SETTING', 'Telefoniya sozlamasi noto‘g‘ri');
  end if;
  insert into public.settings (key, value) values ('telephony', jsonb_build_object('scheme', p ->> 'scheme', 'format', p ->> 'format'))
  on conflict (key) do update set value = excluded.value, updated_at = now();
  if p_secret_hash is not null then
    insert into app_private.secrets (key, hash) values ('telephony', p_secret_hash)
    on conflict (key) do update set hash = excluded.hash, updated_at = now();
  end if;
end $$;

-- p: {call_id, ext, phone, direction: in|out, status: answered|no_answer|busy|failed, duration, recording_url, started_at}
-- Server only (never granted): /api/telephony calls it after checking the token.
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
    -- The client's open lead (the caller's own first), else their latest lead.
    select l2.* into l from public.leads l2 join public.customers c on c.id = l2.customer_id
    where c.phone_e164 = v_phone
    order by app_private.is_open(l2.stage) desc, (l2.owner_id is not distinct from op.id) desc, l2.created_at desc
    limit 1;
  end if;

  insert into public.calls (call_id, lead_id, user_id, phone_e164, direction, status, duration_sec, recording_url, started_at)
  values (v_call, l.id, op.id, v_phone, v_dir, v_status, v_dur, v_rec, v_at);

  if l.id is not null then
    perform app_private.event(l.id, op.id, 'call', null, null, null,
      jsonb_strip_nulls(jsonb_build_object('direction', v_dir, 'status', v_status, 'duration', v_dur, 'recording_url', v_rec)));

    -- Unanswered outgoing call → "Ko'tarmadi" (as the operator who called), unless they already marked it.
    if v_dir = 'out' and v_status in ('no_answer', 'busy') and op.id is not null and l.owner_id = op.id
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

-- Settings screen: is a token set, when did the last call arrive.
create or replace function public.telephony_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  return jsonb_build_object(
    'has_token', exists (select 1 from app_private.secrets where key = 'telephony'),
    'last_call_at', (select max(created_at) from public.calls),
    'calls_today', (select count(*) from public.calls where created_at >= date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'));
end $$;

revoke execute on function public.log_call(jsonb) from public, anon, authenticated;
revoke execute on function public.telephony_status() from public, anon;
grant execute on function public.telephony_status() to authenticated;
revoke execute on function public.admin_set_extension(uuid, text), public.admin_set_telephony(jsonb, text) from public, anon;
grant execute on function public.admin_set_extension(uuid, text), public.admin_set_telephony(jsonb, text) to authenticated;

