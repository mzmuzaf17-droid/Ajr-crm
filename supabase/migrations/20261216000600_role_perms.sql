-- Backend plan step 8: per-role rights for export, import and reports, checked in SQL.
-- The admin can only take a right away from a role that has it today (and give it back):
-- the report and import functions scope their rows by role, so giving them to a new role would leak data.
-- shortcut: no new roles and no granting beyond the defaults; needs row scoping per right first.

create table public.role_perms (
  role public.app_role not null check (role <> 'admin'),
  perm text not null check (perm in ('export', 'import', 'reports')),
  allowed boolean not null default true,
  primary key (role, perm)
);
alter table public.role_perms enable row level security;
revoke all on public.role_perms from public, anon;
grant select on public.role_perms to authenticated;
create policy role_perms_read on public.role_perms for select to authenticated using (public.current_app_role() is not null);

insert into public.role_perms (role, perm) values
  ('rop', 'export'), ('rop', 'import'), ('rop', 'reports'), ('accountant', 'reports');

create or replace function public.has_perm(p_perm text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_app_role() = 'admin', false)
      or coalesce((select allowed from public.role_perms where role = public.current_app_role() and perm = p_perm), false)
$$;

create or replace function app_private.require_perm(p_perm text) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not public.has_perm(p_perm) then
    perform app_private.fail('FORBIDDEN', 'Bu ish uchun ruxsat yo‘q');
  end if;
end $$;

create or replace function public.admin_set_perm(p_role public.app_role, p_perm text, p_allowed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
begin
  update public.role_perms set allowed = p_allowed where role = p_role and perm = p_perm;
  if not found then
    perform app_private.fail('BAD_PERM', 'Bu rolga bu ruxsat berilmaydi');
  end if;
end $$;

-- me() also lists my rights, so the screens hide what SQL would refuse.
create or replace function public.me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', u.id, 'login', u.login, 'full_name', u.full_name, 'role', u.role,
    'must_change_password', u.must_change_password, 'room_id', u.room_id, 'room_name', r.name,
    'perms', array(select p from unnest(array['export', 'import', 'reports']) p where public.has_perm(p)))
  from public.users u left join public.rooms r on r.id = u.room_id
  where u.id = auth.uid() and u.is_active
$$;

create or replace function public.log_export(p_filter jsonb, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  perform app_private.require_perm('export');
  insert into public.export_log (user_id, filter, rows) values (u.id, coalesce(p_filter, '{}'::jsonb), greatest(p_rows, 0));
end $$;

-- import_leads and salary_report keep their bodies (role checks and row scoping) behind a rights check.
alter function public.import_leads(jsonb) rename to import_leads_body;
alter function public.import_leads_body(jsonb) set schema app_private;
revoke execute on function app_private.import_leads_body(jsonb) from public, anon, authenticated;
create function public.import_leads(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_perm('import');
  return app_private.import_leads_body(p_rows);
end $$;

alter function public.salary_report(date) rename to salary_report_body;
alter function public.salary_report_body(date) set schema app_private;
revoke execute on function app_private.salary_report_body(date) from public, anon, authenticated;
create function public.salary_report(p_month date default null)
returns table (
  room_name text, user_id uuid, operator_name text,
  leads int, orders int, orders_sum bigint, success int, success_sum bigint, refused int, pay bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app_private.require_perm('reports');
  return query select * from app_private.salary_report_body(p_month);
end $$;

revoke execute on function public.has_perm(text), public.admin_set_perm(public.app_role, text, boolean),
  public.import_leads(jsonb), public.salary_report(date) from public, anon;
grant execute on function public.has_perm(text), public.admin_set_perm(public.app_role, text, boolean),
  public.import_leads(jsonb), public.salary_report(date) to authenticated;
