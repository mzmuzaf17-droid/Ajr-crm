-- B1.5 "Buyurtmalar" (docs/loyiha.md 17), agreed with Muzaffar 2026-12-26.
-- 1. The board: an order marked Uspeshka or Atkaz stays in the "Zakaz" lane for one day (24 hours from the mark),
--    then shows in "Uspeshka" or "Atkaz". The lead's stage stays "confirmed": only the lane moves, so the order can
--    still be sent again after an Atkaz (B1.4). `lane` is the one place this rule lives; the screen reads it.
-- 2. v_order_list: every order with its whole way, for the "Buyurtmalar" page, the home block and the Atkaz notice.
--    security_invoker: the operator sees their own, the ROP their room, the admin all (the RLS of leads and orders).

create or replace view public.v_leads with (security_invoker = true) as
 SELECT l.id,
    l.stage,
    l.attempts,
    l.lost_reason,
    l.lost_note,
    l.note,
    l.is_repeat,
    l.owner_id,
    l.created_at,
    l.stage_changed_at,
    l.first_call_at,
    l.contacted_at,
    l.confirmed_at,
    l.closed_at,
    l.updated_at,
    (l.stage = ANY (ARRAY['new'::public.lead_stage, 'no_answer'::public.lead_stage, 'consulting'::public.lead_stage, 'callback'::public.lead_stage, 'almost'::public.lead_stage])) AS is_open,
    c.id AS customer_id,
    c.full_name,
    c.phone_masked,
    c.phone_last4,
    c.region,
    c.address,
    l.product_id,
    p.name AS product_name,
    l.source_id,
    s.name AS source_name,
    s.kind AS source_kind,
    t.id AS next_task_id,
    t.kind AS next_task_kind,
    t.due_at AS next_due,
    o.id AS order_id,
    o.total AS order_total,
    c.phone_e164,
    ow.full_name AS owner_name,
    l.assigned_at,
    l.room_id,
    r.name AS room_name,
    l.pipeline,
    l.stage_version,
    c.district,
    o.approval AS order_approval,
    o.delivery_state AS order_delivery,
    o.return_reason AS order_return_reason,
    COALESCE(o.delivered_at, o.returned_at) AS order_done_at,
    CASE
        WHEN l.stage = 'confirmed'::public.lead_stage AND o.delivery_state = 'delivered'::text
             AND o.delivered_at <= now() - '1 day'::interval THEN 'won'::text
        WHEN l.stage = 'confirmed'::public.lead_stage AND o.delivery_state = 'returned'::text
             AND o.returned_at <= now() - '1 day'::interval THEN 'refused'::text
        ELSE l.stage::text
    END AS lane
   FROM (((((((public.leads l
     JOIN public.customers c ON ((c.id = l.customer_id)))
     JOIN public.sources s ON ((s.id = l.source_id)))
     LEFT JOIN public.products p ON ((p.id = l.product_id)))
     LEFT JOIN public.users ow ON ((ow.id = l.owner_id)))
     LEFT JOIN public.rooms r ON ((r.id = l.room_id)))
     LEFT JOIN LATERAL ( SELECT tasks.id,
            tasks.kind,
            tasks.due_at
           FROM public.tasks
          WHERE ((tasks.lead_id = l.id) AND (tasks.done_at IS NULL) AND (tasks.canceled_at IS NULL))
          ORDER BY tasks.due_at
         LIMIT 1) t ON (true))
     LEFT JOIN public.orders o ON (((o.lead_id = l.id) AND (o.status = 'confirmed'::public.order_status))));


create or replace view public.v_order_list with (security_invoker = true) as
select o.id as order_id, o.lead_id, l.owner_id, ow.full_name as owner_name, o.created_by, s.full_name as operator_name,
  l.room_id, r.name as room_name,
  c.full_name, c.phone_e164 as phone,
  coalesce(nullif(btrim(o.address), ''), concat_ws(', ', c.region, c.district, c.address)) as address,
  o.note, o.total, o.taken_total,
  o.confirmed_at as placed_at, o.approval, o.approved_at, ap.full_name as approved_by_name,
  o.approval_reason, o.approval_note,
  o.delivery_state, o.handed_at, o.delivery_date, o.courier_id, k.full_name as courier_name,
  o.delivered_at, o.returned_at, o.return_reason,
  coalesce(o.delivered_at, o.returned_at) as done_at,
  case
    when o.delivery_state = 'with_courier' then 'way'
    when o.delivery_state = 'delivered' then 'won'
    when o.delivery_state = 'returned' then 'lost'
    when o.delivery_state = 'canceled' then 'canceled'
    when o.approval = 'ok' then 'give'
    else o.approval
  end as step,
  coalesce((select string_agg(p.name || ' × ' || i.qty, ', ' order by p.sort, p.name)
    from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id), '') as items,
  coalesce((select sum(i.qty) from public.order_items i where i.order_id = o.id), 0)::int as qty
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
left join public.rooms r on r.id = l.room_id
left join public.users s on s.id = o.created_by
left join public.users ow on ow.id = l.owner_id
left join public.users ap on ap.id = o.approved_by
left join public.couriers k on k.id = o.courier_id
where o.status = 'confirmed' and l.stage = 'confirmed';
revoke all on public.v_order_list from public, anon;
grant select on public.v_order_list to authenticated;
