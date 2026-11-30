-- Access helpers and row level security (docs/spec.md sections 3 and 9).
-- Reads go through RLS; every write goes through a security definer function
-- (20261129000300_functions.sql), so authenticated has no insert/update/delete grants.

create or replace function public.current_app_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.current_room_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select p.room_id from public.profiles p where p.id = auth.uid() and p.is_active
$$;

-- Row visibility of a lead from its room and assignee (cheap: no extra lookup).
create or replace function public.lead_visible(p_room_id uuid, p_assigned_to uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case public.current_app_role()
    when 'admin' then true
    when 'director' then true
    when 'manager' then p_room_id is not null and p_room_id = public.current_room_id()
    when 'operator' then p_assigned_to is not null and p_assigned_to = auth.uid()
    else false
  end
$$;

create or replace function public.can_see_lead(p_lead_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.leads l
    where l.id = p_lead_id and public.lead_visible(l.room_id, l.assigned_to)
  )
$$;

-- Health answers: like a lead, but never the director (spec 3, 9.6).
create or replace function public.can_see_lead_private(p_lead_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_app_role() <> 'director' and public.can_see_lead(p_lead_id)
$$;

create or replace function public.can_see_customer(p_customer_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.leads l
    where l.customer_id = p_customer_id and public.lead_visible(l.room_id, l.assigned_to)
  )
$$;

-- RLS ------------------------------------------------------------------------

alter table public.rooms enable row level security;
alter table public.profiles enable row level security;
alter table public.work_sessions enable row level security;
alter table public.sources enable row level security;
alter table public.products enable row level security;
alter table public.refuse_reasons enable row level security;
alter table public.regions enable row level security;
alter table public.districts enable row level security;
alter table public.app_settings enable row level security;
alter table public.customers enable row level security;
alter table public.batches enable row level security;
alter table public.leads enable row level security;
alter table public.lead_private enable row level security;
alter table public.lead_applications enable row level security;
alter table public.lead_items enable row level security;
alter table public.tasks enable row level security;
alter table public.messages enable row level security;
alter table public.notifications enable row level security;
alter table public.lead_events enable row level security;
alter table public.audit_log enable row level security;
alter table app_private.credentials enable row level security;

create policy rooms_read on public.rooms for select to authenticated using (true);

create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.current_app_role() in ('admin', 'director')
  or room_id = public.current_room_id()
  or role in ('admin', 'director')
);

create policy work_sessions_read on public.work_sessions for select to authenticated using (
  profile_id = auth.uid()
  or public.current_app_role() in ('admin', 'director')
  or (
    public.current_app_role() = 'manager'
    and exists (select 1 from public.profiles p where p.id = profile_id and p.room_id = public.current_room_id())
  )
);

create policy sources_read on public.sources for select to authenticated using (true);
create policy products_read on public.products for select to authenticated using (true);
create policy refuse_reasons_read on public.refuse_reasons for select to authenticated using (true);
create policy regions_read on public.regions for select to authenticated using (true);
create policy districts_read on public.districts for select to authenticated using (true);
create policy app_settings_read on public.app_settings for select to authenticated using (true);

create policy customers_read on public.customers for select to authenticated using (public.can_see_customer(id));

create policy batches_read on public.batches for select to authenticated using (
  public.current_app_role() in ('admin', 'director')
  or (public.current_app_role() = 'manager' and room_id = public.current_room_id())
  or operator_id = auth.uid()
);

create policy leads_read on public.leads for select to authenticated using (public.lead_visible(room_id, assigned_to));
create policy lead_private_read on public.lead_private for select to authenticated using (public.can_see_lead_private(lead_id));
create policy lead_applications_read on public.lead_applications for select to authenticated using (public.can_see_lead(lead_id));
create policy lead_items_read on public.lead_items for select to authenticated using (public.can_see_lead(lead_id));
create policy tasks_read on public.tasks for select to authenticated using (assignee_id = auth.uid() or public.can_see_lead(lead_id));
create policy messages_read on public.messages for select to authenticated using (public.can_see_lead(lead_id));
create policy notifications_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy lead_events_read on public.lead_events for select to authenticated using (public.can_see_lead(lead_id));
create policy audit_log_read on public.audit_log for select to authenticated using (public.current_app_role() = 'admin');
-- app_private.credentials: no policy, no grant: unreadable for authenticated.

-- Grants: read-only, and column level where a column is secret ----------------

grant select on
  public.rooms, public.profiles, public.work_sessions, public.products, public.refuse_reasons,
  public.regions, public.districts, public.app_settings, public.batches, public.leads,
  public.lead_private, public.lead_applications, public.lead_items, public.tasks, public.messages,
  public.notifications, public.lead_events, public.audit_log
to authenticated;

-- Full customer phone is closed at column level (spec 9.6): only get_full_phone() returns it.
grant select (id, phone_masked, full_name, first_seen_at, created_at) on public.customers to authenticated;
-- Webhook token hash never leaves the database.
grant select (id, name, kind, public_key, room_id, is_active, created_at, updated_at) on public.sources to authenticated;
