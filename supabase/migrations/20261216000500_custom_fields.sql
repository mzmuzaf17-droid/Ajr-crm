-- Backend plan step 7: extra lead fields defined by the admin; values in leads.extra (jsonb, code → text).
-- A "maxfiy" field is shown under the questionnaire and its value never goes to the history.
-- shortcut: extra fields are not in the Excel export or the list filters yet; add them when asked.

create table public.field_defs (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]{0,30}$'),
  label text not null check (length(label) between 1 and 60),
  kind text not null check (kind in ('text', 'number', 'date', 'select')),
  options text[] not null default '{}',
  is_secret boolean not null default false,
  is_active boolean not null default true,
  sort int not null default 100,
  created_at timestamptz not null default now()
);
alter table public.field_defs enable row level security;
revoke all on public.field_defs from public, anon;
grant select on public.field_defs to authenticated;
create policy field_defs_read on public.field_defs for select to authenticated using (public.current_app_role() is not null);

alter table public.leads add column extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object');

-- Admin: create (no id) or edit (id) a field. The code is fixed once created (values are stored under it).
create or replace function public.admin_save_field(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_kind text := coalesce(p ->> 'kind', 'text');
  v_opts text[] := coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(coalesce(p -> 'options', '[]')) x
                             where btrim(x) <> ''), '{}');
begin
  if v_kind not in ('text', 'number', 'date', 'select') then
    perform app_private.fail('BAD_FIELD', 'Maydon turi noto‘g‘ri');
  end if;
  if v_kind = 'select' and cardinality(v_opts) = 0 then
    perform app_private.fail('BAD_FIELD', 'Variantlarni yozing');
  end if;
  if length(btrim(coalesce(p ->> 'label', ''))) not between 1 and 60 then
    perform app_private.fail('BAD_FIELD', 'Maydon nomini yozing');
  end if;
  if v_id is null then
    if coalesce(p ->> 'code', '') !~ '^[a-z][a-z0-9_]{0,30}$' then
      perform app_private.fail('BAD_FIELD', 'Kod lotin kichik harf, raqam va _ dan iborat bo‘lsin');
    end if;
    insert into public.field_defs (code, label, kind, options, is_secret, sort)
    values (p ->> 'code', btrim(p ->> 'label'), v_kind, v_opts, coalesce((p ->> 'is_secret')::boolean, false),
            coalesce((p ->> 'sort')::int, 100))
    returning id into v_id;
  else
    update public.field_defs set label = btrim(p ->> 'label'), kind = v_kind, options = v_opts,
      is_secret = coalesce((p ->> 'is_secret')::boolean, is_secret),
      is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      sort = coalesce((p ->> 'sort')::int, sort)
    where id = v_id;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Maydon topilmadi');
    end if;
  end if;
  return v_id;
end $$;

-- Lead card: set extra values ('' or null clears). One "edited" event; secret values are written as null.
create or replace function public.save_lead_extra(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  d public.field_defs;
  k text;
  v text;
  x jsonb := l.extra;
  logged jsonb := '{}';
begin
  if jsonb_typeof(p) <> 'object' then
    perform app_private.fail('BAD_FIELD', 'Ma’lumot noto‘g‘ri');
  end if;
  for k, v in select key, value #>> '{}' from jsonb_each(p) loop
    select * into d from public.field_defs where code = k and is_active;
    if not found then
      perform app_private.fail('BAD_FIELD', 'Bunday maydon yo‘q');
    end if;
    v := nullif(btrim(coalesce(v, '')), '');
    if v is not null and (
         length(v) > 500
         or (d.kind = 'number' and v !~ '^-?\d{1,12}([.,]\d{1,4})?$')
         or (d.kind = 'date' and (v !~ '^\d{4}-\d{2}-\d{2}$' or to_char(to_date(v, 'YYYY-MM-DD'), 'YYYY-MM-DD') <> v))
         or (d.kind = 'select' and not v = any (d.options))) then
      perform app_private.fail('BAD_FIELD', format('“%s” noto‘g‘ri to‘ldirilgan', d.label));
    end if;
    if d.kind = 'number' then v := replace(v, ',', '.'); end if;
    x := case when v is null then x - k else x || jsonb_build_object(k, v) end;
    logged := logged || jsonb_build_object(k, case when d.is_secret then null else v end);
  end loop;
  if x is distinct from l.extra then
    update public.leads set extra = x, updated_at = now() where id = l.id;
    perform app_private.event(l.id, u.id, 'edited', null, null, null, jsonb_build_object('extra', logged));
  end if;
end $$;

revoke execute on function public.admin_save_field(jsonb), public.save_lead_extra(uuid, jsonb) from public, anon;
grant execute on function public.admin_save_field(jsonb), public.save_lead_extra(uuid, jsonb) to authenticated;
