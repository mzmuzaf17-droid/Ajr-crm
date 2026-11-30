-- Admin two-step login (spec 9.8, Q-15): TOTP secrets live in app_private, never readable by authenticated.

create table app_private.mfa_totp (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  secret text not null,
  enabled boolean not null default false,
  failed_attempts int not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  enabled_at timestamptz
);
alter table app_private.mfa_totp enable row level security;

-- Whether the signed-in user has two-step login turned on (no secret is exposed).
create or replace function public.mfa_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select enabled from app_private.mfa_totp where profile_id = auth.uid()), false)
$$;
revoke execute on function public.mfa_enabled() from public;
grant execute on function public.mfa_enabled() to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.mfa_enabled() from anon';
  end if;
end
$$;
