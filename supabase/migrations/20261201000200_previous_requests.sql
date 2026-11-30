-- AC-16: the lead card shows the customer's earlier requests, also when another operator
-- (or room) handled them. RLS hides those leads, so this returns only a short summary
-- (no phone, no address, no form answers) and only to someone who can see the current lead.

create or replace function public.previous_requests(p_lead_id uuid)
returns table (
  id uuid,
  created_at timestamptz,
  stage public.lead_stage,
  lost_kind public.lost_kind,
  order_total bigint,
  assignee_name text,
  room_name text,
  can_open boolean
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.created_at, p.stage, p.lost_kind, p.order_total, a.full_name, r.name,
         public.lead_visible(p.room_id, p.assigned_to)
  from public.leads cur
  join public.leads p on p.customer_id = cur.customer_id and p.id <> cur.id
  left join public.profiles a on a.id = p.assigned_to
  left join public.rooms r on r.id = p.room_id
  where cur.id = p_lead_id
    and public.lead_visible(cur.room_id, cur.assigned_to)
  order by p.created_at desc
  limit 10
$$;
revoke execute on function public.previous_requests(uuid) from public;
grant execute on function public.previous_requests(uuid) to authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.previous_requests(uuid) from anon';
  end if;
end
$$;
