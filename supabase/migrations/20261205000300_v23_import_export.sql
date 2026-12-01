-- D6: Excel import / export.

insert into public.sources (id, name, kind, public_key)
values ('00000000-0000-4000-8000-000000000505', 'Excel import', 'other', 'internal-import')
on conflict (id) do nothing;

-- Who downloaded which slice of the base (the customer list is the most valuable thing here).
create table public.export_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.users (id),
  filter jsonb not null default '{}'::jsonb,
  rows int not null,
  created_at timestamptz not null default now()
);
alter table public.export_log enable row level security;
create policy export_log_read on public.export_log for select to authenticated using (
  public.current_app_role() = 'admin' or user_id = auth.uid()
);
grant select on public.export_log to authenticated;

create or replace function public.log_export(p_filter jsonb, p_rows int) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Eksport faqat ROP va admin uchun');
  end if;
  insert into public.export_log (user_id, filter, rows) values (u.id, coalesce(p_filter, '{}'::jsonb), greatest(p_rows, 0));
end $$;

-- Rows: [{row, full_name, phone, product, region, address, date (YYYY-MM-DD), stage}].
-- Each row: a lead through the usual intake (room of the importer, ROP assigns later),
-- optional past date, optional stage through change_stage. Open duplicates are skipped.
-- One bad row does not stop the others; it is reported with its row number.
create or replace function public.import_leads(p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  r jsonb;
  v_phone text;
  v_res jsonb;
  v_lead uuid;
  v_stage public.lead_stage;
  v_date date;
  v_created int := 0;
  v_dups int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_tomorrow timestamptz := ((now() at time zone 'Asia/Tashkent')::date + 1 + time '10:00') at time zone 'Asia/Tashkent';
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Import faqat ROP va admin uchun');
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 2000 then
    perform app_private.fail('BAD_INPUT', 'Faylda 1 tadan 2000 tagacha qator bo‘lsin');
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      if nullif(trim(coalesce(r ->> 'full_name', '')), '') is null then
        perform app_private.fail('NAME_REQUIRED', 'Ism yozilmagan');
      end if;
      v_phone := app_private.normalize_phone(r ->> 'phone');
      if v_phone is null then
        perform app_private.fail('BAD_PHONE', 'Telefon noto‘g‘ri');
      end if;
      v_stage := coalesce(nullif(r ->> 'stage', '')::public.lead_stage, 'new');
      if v_stage = 'confirmed' then
        perform app_private.fail('BAD_STAGE', 'Zakazni importda qo‘yib bo‘lmaydi — summa kerak. Kartada kiriting');
      end if;
      v_date := nullif(r ->> 'date', '')::date;
      if v_date > (now() at time zone 'Asia/Tashkent')::date then
        perform app_private.fail('BAD_DATE', 'Sana kelajakda bo‘lmasin');
      end if;

      if exists (select 1 from public.leads l join public.customers c on c.id = l.customer_id
                 where c.phone_e164 = v_phone and app_private.is_open(l.stage)) then
        v_dups := v_dups + 1;
        continue;
      end if;

      v_res := app_private.ingest('00000000-0000-4000-8000-000000000505', r - 'stage' - 'date' - 'row', u.id);
      v_lead := (v_res ->> 'id')::uuid;
      if v_date is not null then
        update public.leads set created_at = v_date::timestamp at time zone 'Asia/Tashkent' + interval '10 hours' where id = v_lead;
        update public.lead_events set created_at = v_date::timestamp at time zone 'Asia/Tashkent' + interval '10 hours'
        where lead_id = v_lead and kind = 'created';
      end if;
      if v_stage <> 'new' then
        perform public.change_stage(v_lead, v_stage, case
          when v_stage = 'refused' then jsonb_build_object('reason', 'other', 'note', 'Excel import')
          when v_stage in ('callback', 'almost') then jsonb_build_object('due_at', v_tomorrow, 'note', 'Excel import')
          else jsonb_build_object('note', 'Excel import') end);
      end if;
      v_created := v_created + 1;
    exception when others then
      v_errors := v_errors || jsonb_build_object('row', (r ->> 'row')::int, 'error', regexp_replace(sqlerrm, '^[A-Z_]+: ', ''));
    end;
  end loop;
  return jsonb_build_object('created', v_created, 'duplicates', v_dups, 'errors', v_errors);
end $$;

revoke execute on function public.log_export(jsonb, int), public.import_leads(jsonb) from public, anon;
grant execute on function public.log_export(jsonb, int), public.import_leads(jsonb) to authenticated;
