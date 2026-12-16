-- Backend plan step 11: keys for the public REST API (/api/v1). A key acts as one user, so RLS and
-- the SQL rules apply as in the app. Only the sha256 of the key is stored; the app shows the key once.
-- shortcut: no per-key rate limit; add one (or a reverse-proxy limit) before giving keys to outside parties.

create table app_private.api_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table app_private.api_keys enable row level security;
revoke all on app_private.api_keys from public;

create or replace function public.admin_create_api_key(p_user uuid, p_name text, p_hash text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_id uuid;
begin
  if not exists (select 1 from public.users where id = p_user and is_active) then
    perform app_private.fail('NOT_FOUND', 'Foydalanuvchi topilmadi');
  end if;
  if length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    perform app_private.fail('BAD_KEY', 'Kalit nomini yozing');
  end if;
  insert into app_private.api_keys (user_id, name, key_hash) values (p_user, btrim(p_name), p_hash) returning id into v_id;
  return v_id;
end $$;

create or replace function public.admin_revoke_api_key(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  update app_private.api_keys set revoked_at = now() where id = p_id and revoked_at is null;
end $$;

create or replace function public.admin_api_keys()
returns table (id uuid, name text, user_id uuid, user_name text, created_at timestamptz, last_used_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  return query
  select k.id, k.name, k.user_id, x.full_name, k.created_at, k.last_used_at
  from app_private.api_keys k join public.users x on x.id = k.user_id
  where k.revoked_at is null order by k.created_at;
end $$;

-- Server only: the user a key acts as (null if unknown, revoked or the user is off).
create or replace function app_private.api_key_user(p_hash text) returns uuid
language sql security definer set search_path = '' as $$
  update app_private.api_keys k set last_used_at = now()
  from public.users x
  where k.key_hash = p_hash and k.revoked_at is null and x.id = k.user_id and x.is_active
  returning k.user_id
$$;

revoke execute on function app_private.api_key_user(text) from public;
revoke execute on function public.admin_create_api_key(uuid, text, text), public.admin_revoke_api_key(uuid),
  public.admin_api_keys() from public, anon;
grant execute on function public.admin_create_api_key(uuid, text, text), public.admin_revoke_api_key(uuid),
  public.admin_api_keys() to authenticated;
