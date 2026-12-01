-- D3: "Keyingi lid" — the one lead the caller should work on now.
-- Order: own overdue task → own oldest new lead → own task due today. Only the caller's own work.
create or replace function public.next_lead(p_exclude uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  day_end timestamptz := (date_trunc('day', now() at time zone 'Asia/Tashkent') + interval '1 day') at time zone 'Asia/Tashkent';
  r record;
begin
  select t.lead_id as id, 'overdue' as reason into r
  from public.tasks t join public.leads l on l.id = t.lead_id
  where t.assignee_id = u.id and t.done_at is null and t.canceled_at is null and t.due_at < now()
    and l.owner_id = u.id and app_private.is_open(l.stage) and l.id is distinct from p_exclude
  order by t.due_at limit 1;
  if found then return jsonb_build_object('id', r.id, 'reason', r.reason); end if;

  select l.id, 'new' as reason into r
  from public.leads l
  where l.owner_id = u.id and l.stage = 'new' and l.id is distinct from p_exclude
  order by l.created_at limit 1;
  if found then return jsonb_build_object('id', r.id, 'reason', r.reason); end if;

  select t.lead_id as id, 'today' as reason into r
  from public.tasks t join public.leads l on l.id = t.lead_id
  where t.assignee_id = u.id and t.done_at is null and t.canceled_at is null and t.due_at < day_end
    and l.owner_id = u.id and app_private.is_open(l.stage) and l.id is distinct from p_exclude
  order by t.due_at limit 1;
  if found then return jsonb_build_object('id', r.id, 'reason', r.reason); end if;
  return null;
end $$;

revoke execute on function public.next_lead(uuid) from public, anon;
grant execute on function public.next_lead(uuid) to authenticated;
