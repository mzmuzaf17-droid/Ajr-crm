-- Demo snapshot support: moves every timestamp forward so a snapshot built at deploy time looks "today".
-- Owner-only (never granted to authenticated); used only by the in-process demo database.
create or replace function app_private.demo_shift_time(p_delta interval) returns void
language plpgsql set search_path = '' as $$
declare
  c record;
begin
  set local session_replication_role = replica; -- skip triggers (append-only journals, updated_at)
  for c in
    select table_schema, table_name, column_name
    from information_schema.columns
    where table_schema in ('public', 'app_private') and data_type = 'timestamp with time zone'
      and table_name in (select table_name from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'app_private'))
  loop
    execute format('update %I.%I set %I = %I + $1 where %I is not null', c.table_schema, c.table_name, c.column_name, c.column_name, c.column_name)
    using p_delta;
  end loop;
end
$$;
revoke execute on function app_private.demo_shift_time(interval) from public;
