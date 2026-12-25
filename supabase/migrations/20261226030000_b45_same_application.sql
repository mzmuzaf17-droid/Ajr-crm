-- B4.5 (docs/loyiha.md 18.5): the same application sent twice (a retry, a double click, old leads sent again) counts once.
-- Every application a webhook accepted is remembered. app_private.ingest() stays as it is.

create table app_private.inbound_applications (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.sources (id),
  phone text not null check (phone ~ '^\+998[0-9]{9}$'),
  -- The sender's own number of the application; null when it has none.
  external_id text check (length(external_id) between 1 and 200),
  -- A digest of the other fields, to recognize a double click; null for an application that was itself a double click.
  content text,
  created_at timestamptz not null default now(),
  -- How many times it was sent again and ignored, and when last: the only trace of it.
  ignored int not null default 0,
  ignored_at timestamptz
);
create index inbound_applications_phone_idx on app_private.inbound_applications (phone, source_id);
create index inbound_applications_number_idx on app_private.inbound_applications (source_id, external_id)
  where external_id is not null;
alter table app_private.inbound_applications enable row level security;
revoke all on app_private.inbound_applications from public, anon, authenticated;

-- Webhook intake (C8). Server only: called with the service connection after the secret is checked.
create or replace function public.ingest_lead(p_public_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_source uuid;
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_number text := nullif(trim(coalesce(p ->> 'external_id', '')), '');
  v_content text := md5((p - 'external_id' - 'phone')::text);
  v_click_from timestamptz;
  v_same app_private.inbound_applications;
begin
  select id into v_source from public.sources where public_key = p_public_key and is_active and kind <> 'manual';
  if v_source is null then
    perform app_private.fail('BAD_SOURCE', 'Manba topilmadi yoki o‘chirilgan');
  end if;
  -- A wrong phone is refused by ingest() below.
  if v_phone is not null then
    -- The first lock of the transaction: the second of two equal requests waits here and then sees the first one.
    perform pg_advisory_xact_lock(hashtextextended('inbound_applications ' || v_phone, 0));
    -- A double click matters only while the card is open; a client who applies again after it was closed is not one.
    if exists (select 1 from public.leads l join public.customers c on c.id = l.customer_id
               where c.phone_e164 = v_phone and l.pipeline = 'lidlar' and app_private.is_open(l.stage)) then
      v_click_from := now() - interval '10 minutes';
    end if;

    select * into v_same from app_private.inbound_applications a
    where a.phone = v_phone and a.source_id = v_source and (
      -- The same number: this very application, whenever it comes. A number that came with another phone too is not the
      -- number of one application (a wrong setting, the form's own id): trusting it would lose the clients who come back.
      a.external_id = v_number and not exists (
        select 1 from app_private.inbound_applications o
        where o.source_id = v_source and o.external_id = v_number and o.phone <> v_phone)
      or a.content = v_content and a.created_at > v_click_from)
    order by a.external_id is not distinct from v_number desc, a.created_at desc
    limit 1;

    if v_same.id is not null then
      update app_private.inbound_applications set ignored = ignored + 1, ignored_at = now() where id = v_same.id;
      -- The number of a double click is remembered as well: that request may be sent again later.
      if v_number is not null and v_same.external_id is distinct from v_number then
        insert into app_private.inbound_applications (source_id, phone, external_id) values (v_source, v_phone, v_number);
      end if;
      return jsonb_build_object('duplicate', true, 'repeat', true);
    end if;
    insert into app_private.inbound_applications (source_id, phone, external_id, content)
    values (v_source, v_phone, v_number, v_content);
  end if;
  return app_private.ingest(v_source, p - 'external_id' - 'form', null);
end
$$;
