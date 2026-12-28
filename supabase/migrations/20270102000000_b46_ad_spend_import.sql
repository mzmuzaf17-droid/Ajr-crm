-- B4.6 (docs/loyiha.md 17): ad spend from an Excel file. Only additions: one new function and its helper.

-- "Facebook  Forma" and "facebook forma" are one source; the kind of apostrophe does not matter either.
create function app_private.source_key(p_name text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(coalesce(p_name, '')), E'[\\s\u00a0''"`´‘’ʻʼ]+', '', 'g')
$$;
revoke execute on function app_private.source_key(text) from public, anon, authenticated;

-- p_rows: [{row, source, day, amount}], source is the name in the file. All rows are written or none:
-- with an error in any row nothing is written and the errors are returned. p_dry only counts.
-- Days written with another sum are replaced only with p_replace; the same sum again is not a change.
create function public.import_ad_spend(p_rows jsonb, p_replace boolean default false, p_dry boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_rows jsonb;
  v_errors jsonb;
  v_added int;
  v_changed int;
  v_same int;
  v_total bigint;
begin
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 3000 then
    perform app_private.fail('BAD_INPUT', 'Faylda 1 tadan 3000 tagacha qator bo‘lsin');
  end if;
  -- One writer at a time, as in save_ad_spend().
  perform pg_advisory_xact_lock(hashtext('ad_spend'));

  with x as (
    select (e ->> 'row')::int as row, left(btrim(e ->> 'source'), 100) as source,
      (e ->> 'day')::date as day, (e ->> 'amount')::numeric as amount
    from jsonb_array_elements(p_rows) e
  ),
  -- A switched off source may still have old spend; an active one of the same name comes first.
  s as (
    select distinct on (app_private.source_key(name)) app_private.source_key(name) as key, id,
      count(*) over (partition by app_private.source_key(name), is_active) as twins
    from public.sources where public_key not like 'internal-%'
    order by app_private.source_key(name), is_active desc, id
  ),
  y as (
    select x.*, s.id as source_id, s.twins,
      first_value(x.row) over (partition by s.id, x.day order by x.row) as first_row
    from x left join s on s.key = app_private.source_key(x.source)
  )
  select jsonb_agg(jsonb_build_object('row', row, 'source_id', source_id, 'day', day, 'amount', amount, 'error', case
    when source_id is null then format('Manba topilmadi: “%s”', coalesce(source, ''))
    when twins > 1 then format('“%s” nomli manba bir nechta. Sozlamalarda nomini farqli qiling', source)
    when day is null or day < date '2020-01-01' then 'Sana noto‘g‘ri'
    when day > v_today then 'Sana kelajakda bo‘lmasin'
    when amount is null or amount not between 0 and 10000000000 or amount <> trunc(amount)
      then 'Summa 0 dan 10 000 000 000 so‘mgacha bo‘lsin'
    when first_row <> row then format('Shu manba va kun %s-qatorda ham bor', first_row)
  end) order by row) into v_rows from y;

  select jsonb_agg(jsonb_build_object('row', r -> 'row', 'error', r -> 'error')) into v_errors
  from jsonb_array_elements(v_rows) r where r ->> 'error' is not null;
  if v_errors is not null then
    return jsonb_build_object('added', 0, 'changed', 0, 'same', 0, 'total', 0, 'errors', v_errors);
  end if;

  select count(*) filter (where a.id is null), count(*) filter (where a.amount <> r.amount),
    count(*) filter (where a.amount = r.amount), sum(r.amount)
  into v_added, v_changed, v_same, v_total
  from jsonb_to_recordset(v_rows) r (source_id uuid, day date, amount bigint)
  left join public.ad_spend a on a.source_id = r.source_id and a.day = r.day;

  if not coalesce(p_dry, false) then
    if v_changed > 0 and not coalesce(p_replace, false) then
      perform app_private.fail('SPEND_EXISTS',
        format('%s kunga boshqa summa yozilgan. Faylni qaytadan tekshiring', v_changed));
    end if;
    insert into public.ad_spend (source_id, day, amount, updated_by)
    select r.source_id, r.day, r.amount, u.id
    from jsonb_to_recordset(v_rows) r (source_id uuid, day date, amount bigint)
    on conflict (source_id, day) do update
      set amount = excluded.amount, updated_at = now(), updated_by = excluded.updated_by
      where ad_spend.amount <> excluded.amount;
  end if;
  return jsonb_build_object('added', v_added, 'changed', v_changed, 'same', v_same, 'total', v_total, 'errors', '[]'::jsonb);
end
$$;
revoke execute on function public.import_ad_spend(jsonb, boolean, boolean) from public, anon;
grant execute on function public.import_ad_spend(jsonb, boolean, boolean) to authenticated;
