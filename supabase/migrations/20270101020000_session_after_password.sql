-- A session cookie signed before the person's last password change (theirs or the admin's) no longer signs in.
-- p_issued: the cookie's "iat" (seconds). One second of grace: a cookie signed in the same second as the change is
-- the new one (changePassword signs it right after saving the password).
create or replace function public.session_me(p_issued bigint) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.me()
  where not exists (
    select 1 from app_private.credentials c
    where c.user_id = auth.uid() and c.updated_at >= to_timestamp(p_issued + 1)
  )
$$;
revoke execute on function public.session_me(bigint) from public, anon;
grant execute on function public.session_me(bigint) to authenticated;
