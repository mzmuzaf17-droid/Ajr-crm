-- Keep this historical migration name so existing v2 installations keep their ledger.
-- A new v2 installation requires an empty, dedicated AJR database. Never delete a legacy
-- or unrelated schema. Move data with an explicit, separately tested import instead.
do $$
begin
  if exists (
    select 1
    from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname in ('public', 'app_private')
      and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
      and not (n.nspname = 'app_private' and c.relname = 'schema_migrations')
  ) then
    raise exception 'AJR v2 initial migration requires an empty, dedicated database. Existing data was not removed.';
  end if;
end
$$;
