-- MVP step 4 (docs/loyiha.md 17): admin edits funnel stage names/order and loss reasons.
-- Stages are fixed by code (their rules live in the lead functions): only name and order change.
create or replace function public.admin_save_stage(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_name text := trim(coalesce(p ->> 'name', ''));
begin
  if length(v_name) not between 1 and 60 then
    perform app_private.fail('BAD_NAME', 'Bosqich nomini yozing (60 belgigacha)');
  end if;
  update public.funnel_stages set name = v_name, sort = coalesce((p ->> 'sort')::int, sort) where code = p ->> 'code';
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bosqich topilmadi');
  end if;
end
$$;

-- p: {id?, name, sort, is_active}. Reasons are never deleted (old leads keep them); switch off instead.
create or replace function public.admin_save_loss_reason(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v uuid := nullif(p ->> 'id', '')::uuid;
  v_name text := trim(coalesce(p ->> 'name', ''));
begin
  if length(v_name) not between 1 and 60 then
    perform app_private.fail('BAD_NAME', 'Sabab nomini yozing (60 belgigacha)');
  end if;
  if v is null then
    insert into public.loss_reasons (name, sort, is_active)
    values (v_name, coalesce((p ->> 'sort')::int, 0), coalesce((p ->> 'is_active')::boolean, true))
    returning id into v;
  else
    update public.loss_reasons set name = v_name, sort = coalesce((p ->> 'sort')::int, sort),
      is_active = coalesce((p ->> 'is_active')::boolean, is_active)
    where id = v;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Sabab topilmadi');
    end if;
  end if;
  return v;
exception when unique_violation then
  perform app_private.fail('NAME_TAKEN', 'Bunday sabab bor');
  return null;
end
$$;

revoke execute on function public.admin_save_stage(jsonb), public.admin_save_loss_reason(jsonb) from public, anon;
grant execute on function public.admin_save_stage(jsonb), public.admin_save_loss_reason(jsonb) to authenticated;
