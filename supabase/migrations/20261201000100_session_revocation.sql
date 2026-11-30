-- Sessions end when the password changes (spec 9.8): a stolen or old login cookie stops working
-- after the user changes the password or the admin resets it.

alter table app_private.credentials
  add column sessions_valid_after timestamptz not null default '-infinity';

-- Any new password hash (own change via set_password, admin reset via admin_save_profile)
-- invalidates sessions issued before it.
create or replace function app_private.credentials_password_changed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.password_hash is distinct from old.password_hash then
    new.sessions_valid_after := now();
  end if;
  return new;
end
$$;
revoke execute on function app_private.credentials_password_changed() from public;

create trigger credentials_password_changed
  before update of password_hash on app_private.credentials
  for each row execute function app_private.credentials_password_changed();

-- Called on every request with the session's issue time (JWT iat, whole seconds).
create or replace function public.session_valid(p_issued_at timestamptz) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select p_issued_at >= date_trunc('second', c.sessions_valid_after)
     from app_private.credentials c
     where c.profile_id = auth.uid()),
    false)
$$;
revoke execute on function public.session_valid(timestamptz) from public;
grant execute on function public.session_valid(timestamptz) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.session_valid(timestamptz) from anon';
  end if;
end
$$;
