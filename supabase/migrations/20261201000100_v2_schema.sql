-- v2 schema (docs/loyiha.md 5, 7). Screens only read (RLS); every change goes through functions (v2_functions).

create type public.app_role as enum ('operator', 'admin');
create type public.lead_stage as enum ('new', 'no_answer', 'talked', 'thinking', 'confirmed', 'refused', 'invalid');
create type public.lost_reason as enum ('expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other', 'wrong_number', 'duplicate');
create type public.task_kind as enum ('call', 'retry', 'callback', 'other');
create type public.source_kind as enum ('manual', 'website', 'facebook', 'instagram', 'telegram', 'other');
create type public.event_kind as enum ('created', 'repeat', 'stage', 'note', 'edited', 'phone_viewed', 'task_created', 'task_done', 'order');
create type public.order_status as enum ('confirmed', 'canceled');

create table public.users (
  id uuid primary key default gen_random_uuid(),
  login text not null unique check (login ~ '^[a-z0-9._-]{3,32}$'),
  full_name text not null check (length(trim(full_name)) between 2 and 100),
  role public.app_role not null default 'operator',
  is_active boolean not null default true,
  must_change_password boolean not null default false,
  created_at timestamptz not null default now()
);

create table app_private.credentials (
  user_id uuid primary key references public.users (id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

-- 5 wrong passwords for a login -> 15 minute lock (docs/loyiha.md 2).
create table app_private.login_attempts (
  login text primary key,
  failed int not null default 0,
  first_failed_at timestamptz not null default now(),
  locked_until timestamptz
);

create table public.settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 100),
  price bigint not null default 0 check (price >= 0),
  is_active boolean not null default true,
  sort int not null default 0,
  created_at timestamptz not null default now()
);

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 100),
  kind public.source_kind not null,
  public_key text not null unique,
  secret_hash text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 1 and 100),
  phone_e164 text not null unique check (phone_e164 ~ '^\+998[0-9]{9}$'),
  phone_masked text generated always as (
    substr(phone_e164, 1, 4) || ' ' || substr(phone_e164, 5, 2) || ' *** ' || substr(phone_e164, 10, 2) || ' ' || substr(phone_e164, 12, 2)
  ) stored,
  phone_last4 text generated always as (right(phone_e164, 4)) stored,
  region text,
  address text,
  created_at timestamptz not null default now()
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  product_id uuid references public.products (id),
  source_id uuid not null references public.sources (id),
  owner_id uuid references public.users (id),
  stage public.lead_stage not null default 'new',
  attempts int not null default 0,
  lost_reason public.lost_reason,
  lost_note text,
  note text,
  is_repeat boolean not null default false,
  created_at timestamptz not null default now(),
  stage_changed_at timestamptz not null default now(),
  first_call_at timestamptz,
  contacted_at timestamptz,
  confirmed_at timestamptz,
  closed_at timestamptz,
  updated_at timestamptz not null default now()
);
-- One open lead per customer (a repeat application joins the open one).
create unique index leads_one_open_per_customer on public.leads (customer_id)
  where stage in ('new', 'no_answer', 'talked', 'thinking');
create index leads_stage_idx on public.leads (stage, created_at desc);
create index leads_created_idx on public.leads (created_at);
create index leads_confirmed_idx on public.leads (confirmed_at) where confirmed_at is not null;

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete cascade,
  kind public.task_kind not null,
  title text,
  due_at timestamptz not null,
  assignee_id uuid references public.users (id),
  created_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references public.users (id),
  canceled_at timestamptz
);
create index tasks_open_idx on public.tasks (due_at) where done_at is null and canceled_at is null;
create index tasks_lead_idx on public.tasks (lead_id);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id),
  total bigint not null check (total > 0),
  address text,
  delivery_date date,
  note text,
  status public.order_status not null default 'confirmed',
  created_by uuid references public.users (id),
  confirmed_at timestamptz not null default now(),
  canceled_at timestamptz
);
create unique index orders_one_confirmed_per_lead on public.orders (lead_id) where status = 'confirmed';
create index orders_confirmed_idx on public.orders (confirmed_at) where status = 'confirmed';

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty int not null check (qty between 1 and 100),
  primary key (order_id, product_id)
);

create table public.lead_events (
  id bigint generated always as identity primary key,
  lead_id uuid not null references public.leads (id) on delete cascade,
  actor_id uuid references public.users (id),
  kind public.event_kind not null,
  from_stage public.lead_stage,
  to_stage public.lead_stage,
  note text,
  data jsonb,
  created_at timestamptz not null default now()
);
create index lead_events_lead_idx on public.lead_events (lead_id, created_at desc);

-- ---------------------------------------------------------------- access
-- Who is calling: role of the active signed-in user, or null.
create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select role from public.users where id = auth.uid() and is_active
$$;

-- Today: one operator sees every lead that is unassigned or theirs; admin sees all (ERP E1 adds distribution).
create or replace function public.can_see_lead(p_lead uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead
      and (public.current_app_role() = 'admin'
           or (public.current_app_role() = 'operator' and (l.owner_id is null or l.owner_id = auth.uid())))
  )
$$;

revoke execute on function public.current_app_role(), public.can_see_lead(uuid) from public, anon;
grant execute on function public.current_app_role(), public.can_see_lead(uuid) to authenticated;

alter table public.users enable row level security;
alter table app_private.credentials enable row level security;
alter table app_private.login_attempts enable row level security;
alter table public.settings enable row level security;
alter table public.products enable row level security;
alter table public.sources enable row level security;
alter table public.customers enable row level security;
alter table public.leads enable row level security;
alter table public.tasks enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.lead_events enable row level security;

create policy users_read on public.users for select to authenticated using (public.current_app_role() is not null);
create policy settings_read on public.settings for select to authenticated using (public.current_app_role() is not null);
create policy products_read on public.products for select to authenticated using (public.current_app_role() is not null);
create policy sources_read on public.sources for select to authenticated using (public.current_app_role() is not null);
create policy customers_read on public.customers for select to authenticated using (
  exists (select 1 from public.leads l where l.customer_id = customers.id and public.can_see_lead(l.id))
);
create policy leads_read on public.leads for select to authenticated using (
  public.current_app_role() = 'admin'
  or (public.current_app_role() = 'operator' and (owner_id is null or owner_id = auth.uid()))
);
create policy tasks_read on public.tasks for select to authenticated using (
  public.current_app_role() = 'admin'
  or (public.current_app_role() = 'operator' and (assignee_id is null or assignee_id = auth.uid()))
);
create policy orders_read on public.orders for select to authenticated using (public.can_see_lead(lead_id));
create policy order_items_read on public.order_items for select to authenticated using (
  exists (select 1 from public.orders o where o.id = order_id and public.can_see_lead(o.lead_id))
);
create policy lead_events_read on public.lead_events for select to authenticated using (public.can_see_lead(lead_id));

-- Read-only for signed-in users. The full phone number and webhook secrets are not readable at all.
grant select on public.users, public.settings, public.products, public.leads, public.tasks,
  public.orders, public.order_items, public.lead_events to authenticated;
grant select (id, name, kind, public_key, is_active, created_at) on public.sources to authenticated;
grant select (id, full_name, phone_masked, phone_last4, region, address, created_at) on public.customers to authenticated;

-- ---------------------------------------------------------------- default config (not customer data)
insert into public.settings (key, value) values
  ('pay_percent', '10'),
  ('bonus_step', '40000000'),
  ('bonus_amount', '1000000'),
  ('retry_minutes', '[60, 180]'),
  ('retry_next_day_hour', '10'),
  ('max_attempts', '5');

insert into public.products (name, price, sort) values
  ('AJR Sedana Men', 400000, 1),
  ('AJR Sedana Women', 400000, 2),
  ('AJR Sedana Kids', 400000, 3),
  ('AJR Sedana Omega', 400000, 4),
  ('Ocean Estet for Men', 400000, 5);

insert into public.sources (id, name, kind, public_key) values
  ('00000000-0000-4000-8000-000000000500', 'Qo''lda kiritildi', 'manual', 'internal-manual');

-- ---------------------------------------------------------------- demo snapshot support
-- Moves every timestamp forward so a snapshot built at deploy time looks "today". Owner only.
create or replace function app_private.demo_shift_time(p_delta interval) returns void
language plpgsql set search_path = '' as $$
declare
  c record;
begin
  for c in
    select table_schema, table_name, column_name
    from information_schema.columns
    where table_schema in ('public', 'app_private') and data_type = 'timestamp with time zone'
      and table_name in (select table_name from information_schema.tables where table_type = 'BASE TABLE' and table_schema in ('public', 'app_private'))
  loop
    execute format('update %I.%I set %I = %I + $1 where %I is not null', c.table_schema, c.table_name, c.column_name, c.column_name, c.column_name)
    using p_delta;
  end loop;
  -- Dates (delivery) move by whole days.
  update public.orders set delivery_date = delivery_date + floor(extract(epoch from p_delta) / 86400)::int where delivery_date is not null;
end
$$;
revoke execute on function app_private.demo_shift_time(interval) from public;
