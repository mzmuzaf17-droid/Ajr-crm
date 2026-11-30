-- S20 lead import from CSV / XLSX (D-38; AC-120, AC-121, AC-122).
-- Rows go through the same intake as the webhook (one function), so import and webhook never drift apart.

alter type public.source_kind add value if not exists 'import';

-- The webhook's write path, shared with import. No rate limit here (the webhook keeps its own).
create or replace function app_private.ingest_into(p_source public.sources, p_external_id text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_raw text := nullif(trim(coalesce(p_payload ->> 'phone', '')), '');
  v_name text := nullif(trim(coalesce(p_payload ->> 'name', '')), '');
  v_phone text;
  c record;
  v_lead uuid;
begin
  if p_external_id is not null and exists (
    select 1 from public.lead_applications where source_id = p_source.id and external_id = p_external_id
  ) then
    return jsonb_build_object('status', 'duplicate_request');
  end if;
  if v_raw is null then
    return jsonb_build_object('status', 'ignored');
  end if;

  v_phone := public.normalize_phone(v_raw);
  select * into c from app_private.upsert_customer(v_phone, v_raw, v_name);

  insert into public.leads (customer_id, room_id, source_id, full_name, product_interest, phone_invalid, is_returning, utm)
  values (c.customer_id, p_source.room_id, p_source.id, v_name, nullif(trim(coalesce(p_payload ->> 'product', '')), ''),
          v_phone is null, c.is_returning, nullif(p_payload -> 'utm', '{}'::jsonb))
  returning id into v_lead;

  insert into public.lead_private (lead_id, form_answers) values (v_lead, coalesce(p_payload -> 'answers', '{}'::jsonb));
  insert into public.lead_applications (lead_id, source_id, external_id, payload, dedup_result)
  values (v_lead, p_source.id, p_external_id, p_payload - 'answers',
          case when c.is_returning then 'returning_customer'::public.dedup_result else 'new_customer' end);
  perform app_private.event(v_lead, 'created', jsonb_build_object('source', p_source.name, 'returning', c.is_returning));

  return jsonb_build_object('status', 'created', 'lead_id', v_lead, 'returning', c.is_returning);
end
$$;
revoke execute on function app_private.ingest_into(public.sources, text, jsonb) from public;

-- Same contract as before (spec 8.1); the write path now lives in ingest_into.
create or replace function public.ingest_application(p_source_key text, p_external_id text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.sources;
  v_recent int;
begin
  select * into s from public.sources where public_key = p_source_key and is_active;
  if not found then
    perform app_private.fail('SOURCE_NOT_FOUND', 'Manba topilmadi');
  end if;
  if p_external_id is not null and exists (
    select 1 from public.lead_applications where source_id = s.id and external_id = p_external_id
  ) then
    return jsonb_build_object('status', 'duplicate_request');
  end if;
  if nullif(trim(coalesce(p_payload ->> 'phone', '')), '') is null then
    return jsonb_build_object('status', 'ignored');
  end if;
  select count(*) into v_recent from public.lead_applications
  where source_id = s.id and received_at > now() - interval '1 minute';
  if v_recent >= 120 then
    perform app_private.fail('RATE_LIMIT', 'Juda ko''p so''rov');
  end if;
  return app_private.ingest_into(s, p_external_id, p_payload);
end
$$;

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id),
  source_id uuid references public.sources (id),
  file_name text not null check (length(file_name) <= 200),
  rows_total int not null default 0,
  created int not null default 0,
  new_customers int not null default 0,
  returning_customers int not null default 0,
  duplicates int not null default 0,
  errors int not null default 0,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index imports_room_idx on public.imports (room_id, created_at desc);
alter table public.imports enable row level security;
create policy imports_read on public.imports for select to authenticated using (
  public.current_app_role() = 'admin'
  or (public.current_app_role() = 'manager' and room_id = public.current_room_id())
);
grant select on public.imports to authenticated;

/**
 * p_rows: [{row, name, phone, product, external_id, utm, answers}] (parsed on the server, src/features/import).
 * p_dry_run = true only counts ("Ko'rib chiqish"); false writes leads, one imports row and an audit entry.
 */
create or replace function public.import_leads(p_room uuid, p_file_name text, p_rows jsonb, p_dry_run boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.app_role := app_private.require_role('manager', 'admin');
  v_room uuid := case when r = 'admin' then p_room else public.current_room_id() end;
  s public.sources;
  x jsonb;
  v_phone text;
  v_ext text;
  v_seen_ext text[] := '{}';
  v_seen_phone text[] := '{}';
  v_returning boolean;
  n_rows int := 0;
  n_created int := 0;
  n_new int := 0;
  n_ret int := 0;
  n_dup int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_import uuid;
begin
  if v_room is null or not exists (select 1 from public.rooms where id = v_room) then
    perform app_private.fail('ROOM_REQUIRED', 'Xonani tanlang');
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then
    perform app_private.fail('TOO_MANY_ROWS', 'Bir faylda ko''pi bilan 5000 qator bo''lsin');
  end if;

  select * into s from public.sources where kind = 'import' and room_id = v_room order by created_at limit 1;
  if not found and not p_dry_run then
    insert into public.sources (name, kind, public_key, room_id)
    values ('Import (fayl)', 'import', 'import-' || replace(gen_random_uuid()::text, '-', ''), v_room)
    returning * into s;
  end if;

  for x in select * from jsonb_array_elements(p_rows) loop
    n_rows := n_rows + 1;
    v_phone := public.normalize_phone(x ->> 'phone');
    v_ext := left(nullif(x ->> 'external_id', ''), 100);
    if v_phone is null then
      v_errors := v_errors || jsonb_build_object('row', (x ->> 'row')::int, 'reason', 'Telefon raqami noto‘g‘ri');
      continue;
    end if;
    if nullif(trim(coalesce(x ->> 'name', '')), '') is null then
      v_errors := v_errors || jsonb_build_object('row', (x ->> 'row')::int, 'reason', 'Ism yo‘q');
      continue;
    end if;
    if v_ext = any (v_seen_ext) or (s.id is not null and exists (
      select 1 from public.lead_applications where source_id = s.id and external_id = v_ext
    )) then
      n_dup := n_dup + 1;
      continue;
    end if;
    v_seen_ext := v_seen_ext || v_ext;
    v_returning := v_phone = any (v_seen_phone) or exists (select 1 from public.customers where phone_e164 = v_phone);
    v_seen_phone := v_seen_phone || v_phone;
    if v_returning then n_ret := n_ret + 1; else n_new := n_new + 1; end if;
    if not p_dry_run then
      perform app_private.ingest_into(s, v_ext, jsonb_build_object(
        'name', left(x ->> 'name', 120), 'phone', left(x ->> 'phone', 40), 'product', left(x ->> 'product', 120),
        'utm', coalesce(x -> 'utm', '{}'::jsonb), 'answers', coalesce(x -> 'answers', '{}'::jsonb), 'import', true));
      n_created := n_created + 1;
    end if;
  end loop;

  if not p_dry_run then
    insert into public.imports (room_id, source_id, file_name, rows_total, created, new_customers, returning_customers, duplicates, errors, created_by)
    values (v_room, s.id, left(coalesce(p_file_name, 'fayl'), 200), n_rows, n_created, n_new, n_ret, n_dup, jsonb_array_length(v_errors), auth.uid())
    returning id into v_import;
    perform app_private.audit('import', 'imports', v_import, jsonb_build_object(
      'room', v_room, 'rows', n_rows, 'created', n_created, 'duplicates', n_dup, 'errors', jsonb_array_length(v_errors)));
  end if;

  return jsonb_build_object('rows', n_rows, 'created', n_created, 'new_customers', n_new, 'returning', n_ret,
    'duplicates', n_dup, 'errors', v_errors, 'import_id', v_import);
end
$$;
revoke execute on function public.import_leads(uuid, text, jsonb, boolean) from public;
grant execute on function public.import_leads(uuid, text, jsonb, boolean) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.import_leads(uuid, text, jsonb, boolean) from anon';
  end if;
end
$$;
