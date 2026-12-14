-- MVP step 6 (docs/loyiha.md 17): a lead never leaves its room. Copy of 20261204000100 assign_leads
-- with the room check; the lead's room is no longer overwritten with the operator's.
create or replace function public.assign_leads(p_leads uuid[], p_operator uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  op public.users;
  n int;
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Lidni faqat ROP yoki admin biriktiradi');
  end if;
  select * into op from public.users where id = p_operator and is_active and role = 'operator';
  if not found then
    perform app_private.fail('BAD_OPERATOR', 'Operator topilmadi');
  end if;
  if u.role = 'rop' and op.room_id is distinct from u.room_id then
    perform app_private.fail('FORBIDDEN', 'Bu operator boshqa xonada');
  end if;
  if exists (select 1 from public.leads where id = any(p_leads) and not public.can_see_lead(id)) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  if exists (select 1 from public.leads where id = any(p_leads) and room_id is distinct from op.room_id) then
    perform app_private.fail('OTHER_ROOM', 'Lid boshqa xonaga o‘tmaydi: shu xonadagi operatorni tanlang');
  end if;
  insert into public.lead_events (lead_id, actor_id, kind, note, data)
  select l.id, u.id, 'assigned', op.full_name, jsonb_build_object('from', l.owner_id, 'to', op.id)
  from public.leads l where l.id = any(p_leads) and l.owner_id is distinct from op.id;
  update public.leads set owner_id = op.id, updated_at = now()
  where id = any(p_leads) and owner_id is distinct from op.id;
  get diagnostics n = row_count;
  update public.tasks set assignee_id = op.id
  where lead_id = any(p_leads) and done_at is null and canceled_at is null;
  return n;
end
$$;
