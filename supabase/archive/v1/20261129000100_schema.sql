-- Core schema (docs/spec.md section 4).

create type public.app_role as enum ('operator', 'manager', 'director', 'admin');
create type public.work_status as enum ('working', 'day_closed');
create type public.shift_kind as enum ('morning', 'evening');
create type public.theme_pref as enum ('light', 'dark', 'system');
create type public.source_kind as enum ('tilda', 'form_webhook', 'manual', 'incoming_call');
create type public.lead_stage as enum ('new', 'no_answer', 'callback', 'ordered', 'lost');
create type public.lost_kind as enum ('refused', 'unreachable', 'spam', 'duplicate');
create type public.order_review as enum ('pending', 'confirmed');
create type public.dedup_result as enum ('new_customer', 'returning_customer');
create type public.price_kind as enum ('lead', 'standard', 'base', 'manual');
create type public.task_kind as enum ('callback', 'retry', 'reminder', 'check_order');
create type public.task_status as enum ('open', 'done', 'canceled');
create type public.notification_kind as enum (
  'mention', 'lead_message', 'leads_assigned', 'task_due', 'callback_overdue',
  'lead_reassigned', 'order_pending', 'order_rejected'
);
create type public.lead_event_kind as enum (
  'created', 'application_attached', 'reopened', 'assigned', 'reassigned', 'stage_changed',
  'call_attempt', 'task_created', 'task_done', 'task_canceled', 'task_moved', 'cart_changed',
  'price_changed', 'field_changed', 'ord_set', 'order_confirmed', 'order_rejected',
  'lock_override', 'room_changed'
);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Rooms and staff -----------------------------------------------------------

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 80),
  manager_id uuid,
  lead_cost bigint not null default 0 check (lead_cost >= 0),
  is_pilot boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) between 2 and 120),
  phone_e164 text not null unique check (phone_e164 ~ '^\+998[0-9]{9}$'),
  role public.app_role not null,
  room_id uuid references public.rooms (id),
  shift public.shift_kind,
  work_status public.work_status not null default 'day_closed',
  must_change_password boolean not null default true,
  theme public.theme_pref not null default 'system',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_room_required check (role not in ('operator', 'manager') or room_id is not null),
  constraint profiles_shift_required check (role <> 'operator' or shift is not null)
);
create index profiles_room_idx on public.profiles (room_id);

alter table public.rooms
  add constraint rooms_manager_fk foreign key (manager_id) references public.profiles (id);

create table app_private.credentials (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  password_hash text not null,
  updated_at timestamptz not null default now()
);

create table public.work_sessions (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create index work_sessions_profile_idx on public.work_sessions (profile_id, started_at desc);

-- Reference data --------------------------------------------------------------

create table public.sources (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  kind public.source_kind not null,
  public_key text not null unique check (length(public_key) >= 24),
  secret_hash text,
  room_id uuid references public.rooms (id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sources_room_idx on public.sources (room_id);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text not null default '#6D4AFF',
  list_price bigint not null check (list_price >= 0),
  price_lead bigint not null check (price_lead > 0),
  price_standard bigint not null check (price_standard > 0),
  price_base bigint not null check (price_base > 0),
  min_price bigint not null check (min_price > 0),
  days_per_unit int,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_min_price check (min_price <= least(price_lead, price_standard, price_base))
);

create table public.refuse_reasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  requires_note boolean not null default false,
  sort int not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.regions (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  sort int not null default 0
);

create table public.districts (
  id uuid primary key default gen_random_uuid(),
  region_id uuid not null references public.regions (id),
  name text not null,
  unique (region_id, name)
);

create table public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Customers and leads -------------------------------------------------------------

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  phone_e164 text unique check (phone_e164 is null or phone_e164 ~ '^\+998[0-9]{9}$'),
  phone_raw text,
  phone_masked text generated always as (
    case
      when phone_e164 is null then 'Noto''g''ri raqam'
      else '+998 ' || substr(phone_e164, 5, 2) || ' *** ' || substr(phone_e164, 10, 2) || ' ' || substr(phone_e164, 12, 2)
    end
  ) stored,
  full_name text,
  first_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id),
  operator_id uuid not null references public.profiles (id),
  created_by uuid not null references public.profiles (id),
  lead_count int not null check (lead_count > 0),
  lead_cost_snapshot bigint not null default 0,
  created_at timestamptz not null default now()
);
create index batches_operator_idx on public.batches (operator_id, created_at desc);
create index batches_room_idx on public.batches (room_id, created_at desc);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id),
  room_id uuid references public.rooms (id),
  source_id uuid references public.sources (id),
  assigned_to uuid references public.profiles (id),
  assigned_at timestamptz,
  batch_id uuid references public.batches (id),
  stage public.lead_stage not null default 'new',
  lost_kind public.lost_kind,
  refuse_reason_id uuid references public.refuse_reasons (id),
  lost_note text,
  duplicate_of uuid references public.leads (id),
  full_name text,
  region_id uuid references public.regions (id),
  district_id uuid references public.districts (id),
  street_address text,
  landmark text,
  product_interest text,
  phone_invalid boolean not null default false,
  is_returning boolean not null default false,
  utm jsonb,
  ord_number text,
  order_total bigint,
  order_review public.order_review,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  attempts_count int not null default 0,
  no_answer_count int not null default 0,
  first_attempt_at timestamptz,
  last_attempt_at timestamptz,
  no_answer_started_at timestamptz,
  closed_at timestamptz,
  last_activity_at timestamptz not null default now(),
  locked_by uuid references public.profiles (id),
  locked_until timestamptz,
  created_by uuid references public.profiles (id),
  version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leads_lost_kind check ((stage = 'lost') = (lost_kind is not null)),
  constraint leads_refused_reason check (lost_kind is distinct from 'refused' or refuse_reason_id is not null),
  constraint leads_ordered_fields check (stage <> 'ordered' or (ord_number is not null and order_total > 0)),
  constraint leads_order_review check ((stage = 'ordered') = (order_review is not null)),
  constraint leads_assigned_at check (assigned_to is null or assigned_at is not null)
);
create index leads_room_stage_idx on public.leads (room_id, stage);
create index leads_assignee_stage_idx on public.leads (assigned_to, stage);
create index leads_customer_idx on public.leads (customer_id, created_at desc);
create index leads_created_idx on public.leads (created_at);
create index leads_open_idx on public.leads (room_id, assigned_to, last_activity_at)
  where stage in ('new', 'no_answer', 'callback');
create index leads_batch_idx on public.leads (batch_id);
create index leads_pending_order_idx on public.leads (room_id) where order_review = 'pending';
create trigger leads_touch before update on public.leads
  for each row execute function public.touch_updated_at();

create table public.lead_private (
  lead_id uuid primary key references public.leads (id) on delete cascade,
  form_answers jsonb not null default '{}'::jsonb
);

create table public.lead_applications (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id),
  source_id uuid references public.sources (id),
  external_id text,
  payload jsonb not null,
  dedup_result public.dedup_result not null,
  received_at timestamptz not null default now(),
  unique (source_id, external_id)
);
create index lead_applications_lead_idx on public.lead_applications (lead_id);
create index lead_applications_source_time_idx on public.lead_applications (source_id, received_at desc);
create index lead_applications_time_idx on public.lead_applications (received_at);

create table public.lead_items (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  product_id uuid not null references public.products (id),
  qty int not null check (qty > 0),
  price_kind public.price_kind not null,
  unit_price bigint not null check (unit_price > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lead_id, product_id)
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  kind public.task_kind not null,
  due_at timestamptz not null,
  assignee_id uuid not null references public.profiles (id),
  note text,
  status public.task_status not null default 'open',
  created_by uuid references public.profiles (id),
  done_at timestamptz,
  due_notified_at timestamptz,
  overdue_escalated_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index tasks_one_open_call_idx on public.tasks (lead_id)
  where status = 'open' and kind in ('callback', 'retry');
create index tasks_assignee_open_idx on public.tasks (assignee_id, due_at) where status = 'open';
create index tasks_lead_idx on public.tasks (lead_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  author_id uuid not null references public.profiles (id),
  body text not null check (length(body) between 1 and 2000),
  mentions uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index messages_lead_idx on public.messages (lead_id, created_at);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  kind public.notification_kind not null,
  lead_id uuid references public.leads (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.lead_events (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  actor_id uuid references public.profiles (id),
  kind public.lead_event_kind not null,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index lead_events_lead_idx on public.lead_events (lead_id, created_at);

create table public.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id),
  action text not null,
  entity text,
  entity_id uuid,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_time_idx on public.audit_log (created_at desc);

-- Append-only journals: no update or delete, even for the owner role.
create or replace function app_private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'APPEND_ONLY: Bu jurnalni o''zgartirib bo''lmaydi';
end
$$;
create trigger lead_events_append_only before update or delete on public.lead_events
  for each row execute function app_private.forbid_change();
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function app_private.forbid_change();
create trigger lead_events_no_truncate before truncate on public.lead_events
  for each statement execute function app_private.forbid_change();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function app_private.forbid_change();

create trigger rooms_touch before update on public.rooms for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger sources_touch before update on public.sources for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger lead_items_touch before update on public.lead_items for each row execute function public.touch_updated_at();

-- Settings defaults (docs/spec.md 4.1, decisions D-26).
insert into public.app_settings (key, value) values
  ('no_answer_schedule', '["15m","1h","3h","next_day_10:00","daily_10:00"]'),
  ('no_answer_max_days', '5'),
  ('shifts', '{"morning":{"start":"09:00","end":"18:00"},"evening":{"start":"15:00","end":"21:00"},"all":{"start":"09:00","end":"21:00"}}'),
  ('callback_overdue_days', '3'),
  ('ord_pattern', '"^ORD-\\d{3,}$"'),
  ('timezone', '"Asia/Tashkent"');
