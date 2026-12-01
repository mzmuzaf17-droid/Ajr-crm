-- D4: "Tanlash" — close several leads at once (Atkaz / Spam) with one reason.
-- Each lead goes through change_stage (same rules, same history); one failure cancels all.
create or replace function public.close_leads(p_leads uuid[], p_stage public.lead_stage, p_reason public.lost_reason, p_note text)
returns int language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  id uuid;
  n int := 0;
begin
  if p_stage not in ('refused', 'invalid') then
    perform app_private.fail('BAD_STAGE', 'Bir nechta lidni faqat Atkaz yoki Spam qilib yopish mumkin');
  end if;
  if coalesce(cardinality(p_leads), 0) = 0 or cardinality(p_leads) > 500 then
    perform app_private.fail('BAD_INPUT', '1 tadan 500 tagacha lid tanlang');
  end if;
  foreach id in array p_leads loop
    perform public.change_stage(id, p_stage, jsonb_strip_nulls(jsonb_build_object('reason', p_reason, 'note', p_note)));
    n := n + 1;
  end loop;
  return n;
end $$;

revoke execute on function public.close_leads(uuid[], public.lead_stage, public.lost_reason, text) from public, anon;
grant execute on function public.close_leads(uuid[], public.lead_stage, public.lost_reason, text) to authenticated;
