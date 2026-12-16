-- Backend plan step 1: outbox — background jobs in Postgres (no Redis).
-- A worker takes due jobs with a 2-minute lease (for update skip locked), then marks each done or failed;
-- a failure is retried after 1, 5, 30, 120 minutes and stops after 5 attempts. Admin sees and retries jobs.

create table app_private.outbox (
  id bigint generated always as identity primary key,
  kind text not null check (kind ~ '^[a-z0-9_.]{1,64}$'),
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null default now(),
  attempts int not null default 0,
  last_error text,
  done_at timestamptz,
  failed_at timestamptz,
  created_at timestamptz not null default now()
);
create index outbox_due on app_private.outbox (run_at) where done_at is null and failed_at is null;
alter table app_private.outbox enable row level security;
revoke all on app_private.outbox from public;

create function app_private.outbox_add(p_kind text, p_payload jsonb, p_run_at timestamptz default now())
returns bigint language sql volatile security definer set search_path = '' as $$
  insert into app_private.outbox (kind, payload, run_at) values (p_kind, coalesce(p_payload, '{}'::jsonb), p_run_at)
  returning id;
$$;

create function app_private.outbox_take(p_limit int default 20)
returns setof app_private.outbox language sql volatile security definer set search_path = '' as $$
  update app_private.outbox o set attempts = o.attempts + 1, run_at = now() + interval '2 minutes'
  where o.id in (
    select id from app_private.outbox
    where done_at is null and failed_at is null and run_at <= now()
    order by run_at, id limit least(greatest(p_limit, 1), 100)
    for update skip locked)
  returning o.*;
$$;

create function app_private.outbox_done(p_id bigint)
returns void language sql volatile security definer set search_path = '' as $$
  update app_private.outbox set done_at = now(), last_error = null where id = p_id;
$$;

create function app_private.outbox_fail(p_id bigint, p_error text)
returns void language sql volatile security definer set search_path = '' as $$
  update app_private.outbox set
    last_error = left(p_error, 500),
    failed_at = case when attempts >= 5 then now() end,
    run_at = now() + make_interval(mins => (array[1, 5, 30, 120]::int[])[least(greatest(attempts, 1), 4)])
  where id = p_id;
$$;

-- The 30-minute / 3-day alerts (take_alerts marks each once) become one outbox job per message.
create function app_private.enqueue_alerts()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare n int;
begin
  insert into app_private.outbox (kind, payload)
  select 'telegram.alert', to_jsonb(a) from app_private.take_alerts() a;
  get diagnostics n = row_count;
  return n;
end $$;

revoke execute on function app_private.outbox_add(text, jsonb, timestamptz) from public;
revoke execute on function app_private.outbox_take(int) from public;
revoke execute on function app_private.outbox_done(bigint) from public;
revoke execute on function app_private.outbox_fail(bigint, text) from public;
revoke execute on function app_private.enqueue_alerts() from public;

-- Admin: the last 200 jobs, waiting and failed first; payload left out (it may name people).
create function public.outbox_list()
returns table (id bigint, kind text, attempts int, last_error text, run_at timestamptz, done_at timestamptz,
  failed_at timestamptz, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  return query
    select o.id, o.kind, o.attempts, o.last_error, o.run_at, o.done_at, o.failed_at, o.created_at
    from app_private.outbox o
    order by (o.done_at is not null), o.created_at desc limit 200;
end $$;

create function public.outbox_retry(p_id bigint)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  update app_private.outbox set failed_at = null, attempts = 0, run_at = now() where id = p_id and done_at is null;
end $$;

revoke execute on function public.outbox_list() from public, anon;
revoke execute on function public.outbox_retry(bigint) from public, anon;
grant execute on function public.outbox_list() to authenticated;
grant execute on function public.outbox_retry(bigint) to authenticated;
