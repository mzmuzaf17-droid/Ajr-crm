-- The app connects as the database owner and switches to `authenticated` per request (RLS).
-- Managed Postgres (Neon, Supabase, a plain server) does not always make the owner a member: grant it once.
-- PostgreSQL 16+: a CREATEROLE owner holds the role only WITH ADMIN (no SET/INHERIT), which `member` reports as true —
-- so check USAGE, which is false until the role is really granted.
do $$
begin
  if not pg_has_role(current_user, 'authenticated', 'USAGE') then
    execute format('grant authenticated to %I', current_user);
  end if;
exception when others then
  raise notice 'could not grant authenticated to %: %', current_user, sqlerrm;
end
$$;
