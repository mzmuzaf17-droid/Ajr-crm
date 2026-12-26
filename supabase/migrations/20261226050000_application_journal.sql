-- 18.3 (docs/loyiha.md): an application that could not become a lead (no phone, a wrong one, an error inside the CRM) is
-- kept until the ROP or the admin turns it into a lead or takes it off the list. Accepted ones are in inbound_applications.

create table app_private.failed_applications (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id),
  reason text not null check (reason in ('no_phone', 'empty_phone', 'bad_phone', 'error')),
  -- Known fields, phones found in the unknown ones and, when there is no phone field, the names of the fields. Never
  -- other answers: they may be about health. Emptied when the application is closed, and so are the four below.
  data jsonb not null,
  -- The phones found in it, normalized: the same client coming right later closes it.
  phones text[] not null default '{}',
  external_id text check (length(external_id) between 1 and 200),
  -- Of the data, to count the same one once; a phone could be guessed from it.
  digest text not null,
  times int not null default 1,
  created_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid references public.users (id),
  -- again: the application came right later
  result text check (result in ('lead', 'dismissed', 'again')),
  lead_id uuid references public.leads (id),
  check ((closed_at is null) = (result is null))
);
create unique index failed_applications_open_idx on app_private.failed_applications (source_id, digest) where closed_at is null;
create index inbound_applications_recent_idx on app_private.inbound_applications (created_at desc);
alter table app_private.failed_applications enable row level security;
revoke all on app_private.failed_applications from public, anon, authenticated;

-- The room an application of this source goes to, as in ingest(): its own while it is active, else the first one.
create function app_private.source_room(p_source uuid) returns uuid
language sql stable set search_path = '' as $$
  select coalesce((select s.room_id from public.sources s join public.rooms r on r.id = s.room_id and r.is_active
    where s.id = p_source), app_private.default_room())
$$;

-- Sources whose applications the caller may see: the admin all, a ROP those of the own room.
create function app_private.journal_sources() returns uuid[]
language plpgsql stable set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Arizalarni faqat ROP va admin ko‘radi');
  end if;
  return coalesce((select array_agg(s.id) from public.sources s
    where u.role = 'admin' or app_private.source_room(s.id) = u.room_id), '{}');
end
$$;

-- Server only (the webhook, after the secret is checked).
create function public.keep_application(p_public_key text, p jsonb, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_source uuid;
  v_phones jsonb;
  v_data jsonb;
begin
  select id into v_source from public.sources where public_key = p_public_key and is_active and kind <> 'manual';
  if v_source is null then
    perform app_private.fail('BAD_SOURCE', 'Manba topilmadi yoki o‘chirilgan');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('field', left(x ->> 'field', 60), 'value', x ->> 'value')), '[]') into v_phones
  from (select x from jsonb_array_elements(coalesce(p -> 'phones', '[]')) x
        where x ->> 'value' ~ '^[-+() .0-9]{7,25}$'
          and (left(x ->> 'value', 1) = '+' or app_private.normalize_phone(x ->> 'value') is not null) limit 5) y;
  v_data := jsonb_strip_nulls(jsonb_build_object('full_name', left(p ->> 'full_name', 100), 'phone', left(p ->> 'phone', 40),
    'product', left(p ->> 'product', 120), 'region', left(p ->> 'region', 100), 'address', left(p ->> 'address', 300),
    'note', left(p ->> 'note', 1000), 'form', left(p ->> 'form', 64), 'phones', v_phones,
    -- Only to correct the form: the name of a ticked box is an answer ("Diabet").
    'fields', (select coalesce(jsonb_agg(left(f, 60)) filter (where p_reason = 'no_phone'), '[]')
               from (select f from jsonb_array_elements_text(coalesce(p -> 'fields', '[]')) f limit 20) y)));

  -- The token of a site form can be read by anybody: a flood must not bury the clients.
  if (select count(*) from app_private.failed_applications f where f.source_id = v_source and f.closed_at is null) >= 1000
    and not exists (select 1 from app_private.failed_applications f
      where f.source_id = v_source and f.closed_at is null and f.digest = md5(p_reason || v_data::text)) then
    perform app_private.fail('TOO_MANY', 'Bu manbada ochiq arizalar juda ko‘p');
  end if;

  insert into app_private.failed_applications (source_id, reason, data, external_id, digest, phones)
  values (v_source, p_reason, v_data, nullif(left(trim(p ->> 'external_id'), 200), ''), md5(p_reason || v_data::text),
    array(select distinct n from (
      select app_private.normalize_phone(p ->> 'phone') as n
      union all select app_private.normalize_phone(x ->> 'value') from jsonb_array_elements(v_phones) x) y where n is not null))
  on conflict (source_id, digest) where closed_at is null
    do update set times = app_private.failed_applications.times + 1, last_at = now(),
      external_id = coalesce(excluded.external_id, app_private.failed_applications.external_id);
end
$$;

create function public.failed_applications()
returns table (id uuid, reason text, source text, full_name text, phone text, product text, region text, address text,
  note text, fields jsonb, phones jsonb, times int, created_at timestamptz, last_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sources uuid[] := app_private.journal_sources();
begin
  return query
    select f.id, f.reason, s.name, f.data ->> 'full_name', f.data ->> 'phone', f.data ->> 'product', f.data ->> 'region',
      f.data ->> 'address', f.data ->> 'note', f.data -> 'fields', f.data -> 'phones', f.times, f.created_at, f.last_at
    from app_private.failed_applications f join public.sources s on s.id = f.source_id
    where f.closed_at is null and f.source_id = any(v_sources)
    order by f.last_at desc, f.id limit 200;
end
$$;

-- For the menu of everybody: an operator simply has none.
create function public.failed_applications_count() returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from app_private.failed_applications f
  cross join (select role, room_id from public.users where id = auth.uid() and is_active) u
  where f.closed_at is null and (u.role = 'admin' or (u.role = 'rop' and app_private.source_room(f.source_id) = u.room_id))
$$;

create function public.recent_applications()
returns table (at timestamptz, source text, phone text, ignored int, ignored_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_sources uuid[] := app_private.journal_sources();
begin
  return query
    select a.created_at, s.name, a.phone, a.ignored, a.ignored_at
    from app_private.inbound_applications a join public.sources s on s.id = a.source_id
    -- Without content: only the second number of a double click.
    where a.content is not null and a.source_id = any(v_sources)
    order by a.created_at desc limit 50;
end
$$;

-- Locks the application for the caller; refuses one of another room and one that is already closed.
create function app_private.open_application(p_id uuid) returns app_private.failed_applications
language plpgsql set search_path = '' as $$
declare
  v_sources uuid[] := app_private.journal_sources();
  f app_private.failed_applications;
begin
  select * into f from app_private.failed_applications where id = p_id for update;
  if f.id is null or f.source_id <> all(v_sources) then
    perform app_private.fail('FORBIDDEN', 'Bu ariza sizning xonangizniki emas');
  end if;
  if f.closed_at is not null then
    perform app_private.fail('ALREADY_CLOSED', 'Bu ariza allaqachon ko‘rib chiqilgan');
  end if;
  return f;
end
$$;

-- As if it had come right: the same check for a repeat, the same notes, room and turn as for the webhook.
create function public.fix_application(p_id uuid, p_phone text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  f app_private.failed_applications := app_private.open_application(p_id);
  v_phone text := app_private.normalize_phone(p_phone);
  r jsonb;
begin
  if v_phone is null then
    perform app_private.fail('BAD_PHONE', 'Telefon raqami noto‘g‘ri. Masalan: +998 90 123 45 67');
  end if;
  r := public.ingest_lead((select public_key from public.sources where id = f.source_id),
    (f.data - 'phones' - 'fields') || jsonb_build_object('phone', v_phone, 'external_id', f.external_id,
      'full_name', left(coalesce(nullif(trim(p_name), ''), f.data ->> 'full_name'), 100)));
  update app_private.failed_applications set closed_at = now(), closed_by = auth.uid(), result = 'lead',
    lead_id = (r ->> 'id')::uuid, data = '{}', phones = '{}', digest = '', external_id = null where id = p_id;
  -- Without an id: this client's application is already counted, or it was written on a card of another room.
  return jsonb_build_object('id', r ->> 'id', 'duplicate', (r ->> 'duplicate')::boolean);
end
$$;

create function public.dismiss_application(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.open_application(p_id);
  update app_private.failed_applications set closed_at = now(), closed_by = auth.uid(), result = 'dismissed',
    data = '{}', phones = '{}', digest = '', external_id = null where id = p_id;
end
$$;

-- The same application came right later: nothing is left to do with the failed one. Only when there is no doubt that it is
-- the same: an extra line on the list is better than a client nobody calls.
create function app_private.application_came_right() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  -- This phone is all the failed one has, and it is the only such one (not the phone of the shop in every form).
  v_ids := array(select id from app_private.failed_applications
    where closed_at is null and source_id = new.source_id and phones = array[new.phone]);
  -- Or its number, when there is no phone at all to call; never a number that came with others too (18.5).
  if cardinality(v_ids) <> 1 and not exists (select 1 from app_private.inbound_applications o
      where o.source_id = new.source_id and o.external_id = new.external_id and o.phone <> new.phone) then
    v_ids := array(select id from app_private.failed_applications
      where closed_at is null and source_id = new.source_id and external_id = new.external_id);
    if exists (select 1 from app_private.failed_applications where id = any(v_ids) and (phones <> '{}' or data ? 'phone')) then
      return null;
    end if;
  end if;
  if cardinality(v_ids) = 1 then
    -- "skip locked": the ROP may be fixing it at this very moment, holding it and waiting for the lock of this phone.
    update app_private.failed_applications set closed_at = now(), result = 'again',
      data = '{}', phones = '{}', digest = '', external_id = null
    where id in (select id from app_private.failed_applications where id = v_ids[1] and closed_at is null for update skip locked);
  end if;
  return null;
end
$$;
create trigger inbound_applications_came_right after insert on app_private.inbound_applications
  for each row execute function app_private.application_came_right();

revoke execute on function app_private.source_room(uuid), app_private.journal_sources(), app_private.open_application(uuid),
  app_private.application_came_right(), public.keep_application(text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.failed_applications(), public.failed_applications_count(), public.recent_applications(),
  public.fix_application(uuid, text, text), public.dismiss_application(uuid) from public, anon;
grant execute on function public.failed_applications(), public.failed_applications_count(), public.recent_applications(),
  public.fix_application(uuid, text, text), public.dismiss_application(uuid) to authenticated;
