-- Read models (docs/spec.md 4.2, 11). All views are security_invoker: RLS of the caller applies.
-- Every number on a screen comes from one of these.

create view public.v_leads with (security_invoker = true) as
select
  l.id, l.customer_id, l.room_id, l.source_id, l.assigned_to, l.assigned_at, l.batch_id, l.stage, l.lost_kind,
  l.refuse_reason_id, l.lost_note, l.duplicate_of, l.full_name, l.region_id, l.district_id, l.street_address,
  l.landmark, l.product_interest, l.phone_invalid, l.is_returning, l.utm, l.ord_number, l.order_total, l.order_review,
  l.reviewed_by, l.reviewed_at, l.attempts_count, l.no_answer_count, l.first_attempt_at, l.last_attempt_at,
  l.no_answer_started_at, l.closed_at, l.last_activity_at, l.locked_by, l.locked_until, l.version, l.created_at,
  c.phone_masked,
  s.name as source_name,
  s.kind as source_kind,
  a.full_name as assignee_name,
  rm.name as room_name,
  rg.name as region_name,
  d.name as district_name,
  rr.name as refuse_reason_name,
  nt.id as next_task_id,
  nt.kind as next_task_kind,
  nt.due_at as next_task_at,
  nt.note as next_task_note,
  (nt.id is not null) as has_open_task,
  (l.stage in ('new', 'no_answer', 'callback') and l.assigned_to is not null and l.stage <> 'new' and nt.id is null) as is_red,
  case when l.stage = 'new' and l.first_attempt_at is null
    then floor(extract(epoch from now() - coalesce(l.assigned_at, l.created_at)) / 60)::int end as waiting_minutes,
  (l.stage in ('new', 'no_answer', 'callback')) as is_open,
  coalesce(ci.items_label, '') as items_label,
  coalesce(ci.items_total, 0)::bigint as cart_total,
  coalesce(ci.items_count, 0)::int as cart_lines
from public.leads l
join public.customers c on c.id = l.customer_id
left join public.sources s on s.id = l.source_id
left join public.profiles a on a.id = l.assigned_to
left join public.rooms rm on rm.id = l.room_id
left join public.regions rg on rg.id = l.region_id
left join public.districts d on d.id = l.district_id
left join public.refuse_reasons rr on rr.id = l.refuse_reason_id
left join lateral (
  select t.id, t.kind, t.due_at, t.note from public.tasks t
  where t.lead_id = l.id and t.status = 'open'
  order by t.due_at limit 1
) nt on true
left join lateral (
  select string_agg(p.name || ' × ' || li.qty, ', ' order by p.sort) as items_label,
         sum(li.qty * li.unit_price) as items_total,
         count(*) as items_count
  from public.lead_items li join public.products p on p.id = li.product_id
  where li.lead_id = l.id
) ci on true;

-- Operator queue order (spec 7.3): due/overdue tasks first (oldest first), then new assigned (oldest first), then the rest.
create view public.v_queue with (security_invoker = true) as
select v.*,
  case
    when v.next_task_at is not null and v.next_task_at <= now() then 1
    when v.stage = 'new' then 2
    else 3
  end as queue_group,
  case
    when v.next_task_at is not null and v.next_task_at <= now() then v.next_task_at
    when v.stage = 'new' then coalesce(v.assigned_at, v.created_at)
    else coalesce(v.next_task_at, v.last_activity_at)
  end as queue_sort
from public.v_leads v
where v.is_open and v.assigned_to is not null;

-- Batch statistics (spec 4.2, AC-24). "Summa" counts confirmed orders only (D-25, D-28).
create view public.v_batch_stats with (security_invoker = true) as
select
  b.id, b.room_id, b.operator_id, b.created_by, b.lead_count, b.lead_cost_snapshot, b.created_at,
  (b.lead_count * b.lead_cost_snapshot)::bigint as cost,
  count(l.id) filter (where l.stage in ('new', 'no_answer', 'callback'))::int as open_count,
  count(l.id) filter (where l.stage = 'ordered')::int as ordered_count,
  count(l.id) filter (where l.order_review = 'confirmed')::int as confirmed_count,
  coalesce(sum(l.order_total) filter (where l.order_review = 'confirmed'), 0)::bigint as confirmed_sum,
  case when b.lead_count > 0 then round(100.0 * count(l.id) filter (where l.stage = 'ordered') / b.lead_count)::int else 0 end as ordered_pct
from public.batches b
left join public.leads l on l.batch_id = b.id
group by b.id;

-- Operator cards (spec 7.5, D-28): sums of confirmed orders by order confirmation time.
create view public.v_operator_stats with (security_invoker = true) as
select
  p.id as operator_id, p.full_name, p.room_id, p.shift, p.work_status, p.is_active,
  (select count(*) from public.leads l where l.assigned_to = p.id and l.stage in ('new', 'no_answer', 'callback'))::int as active_leads,
  (select count(*) from public.leads l where l.assigned_to = p.id and l.stage in ('new', 'no_answer', 'callback')
     and l.stage <> 'new' and not exists (select 1 from public.tasks t where t.lead_id = l.id and t.status = 'open'))::int as red_leads,
  (select count(*) from public.leads l where l.assigned_to = p.id and l.order_review = 'pending')::int as pending_orders,
  (select count(*) from public.leads l where l.assigned_to = p.id and l.order_review = 'confirmed'
     and (l.reviewed_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date)::int as orders_today,
  (select coalesce(sum(l.order_total), 0) from public.leads l where l.assigned_to = p.id and l.order_review = 'confirmed'
     and (l.reviewed_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date)::bigint as sum_today,
  (select count(*) from public.leads l where l.assigned_to = p.id and l.order_review = 'confirmed'
     and date_trunc('month', l.reviewed_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent'))::int as orders_month,
  (select coalesce(sum(l.order_total), 0) from public.leads l where l.assigned_to = p.id and l.order_review = 'confirmed'
     and date_trunc('month', l.reviewed_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent'))::bigint as sum_month,
  (select count(*) from public.lead_events e join public.leads l on l.id = e.lead_id
     where l.assigned_to = p.id and e.kind = 'call_attempt' and e.actor_id = p.id
     and (e.created_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date)::int as attempts_today
from public.profiles p
where p.role = 'operator';

-- Daily metrics M1–M7 (spec 11). One row per local day and room.
create view public.v_daily_metrics with (security_invoker = true) as
with base as (
  select l.*, (l.created_at at time zone 'Asia/Tashkent')::date as day
  from public.leads l
)
select
  b.day,
  b.room_id,
  count(*)::int as leads_total,
  -- M1: speed to lead, minutes
  round(avg(extract(epoch from b.first_attempt_at - b.created_at) / 60) filter (where b.first_attempt_at is not null))::int as m1_avg_minutes,
  round((percentile_cont(0.9) within group (order by extract(epoch from b.first_attempt_at - b.created_at) / 60))::numeric)::int as m1_p90_minutes,
  -- M2: lost leads: older than 24h without any attempt
  count(*) filter (where b.attempts_count = 0 and b.created_at < now() - interval '24 hours')::int as m2_lost,
  -- M3: contact rate
  count(*) filter (where b.stage in ('callback', 'ordered') or b.lost_kind = 'refused')::int as m3_talked,
  case when count(*) > 0 then round(100.0 * count(*) filter (where b.stage in ('callback', 'ordered') or b.lost_kind = 'refused') / count(*))::int else 0 end as m3_pct,
  -- M4: confirmed order sum and count (D-28)
  count(*) filter (where b.order_review = 'confirmed')::int as m4_orders,
  coalesce(sum(b.order_total) filter (where b.order_review = 'confirmed'), 0)::bigint as m4_sum,
  count(*) filter (where b.order_review = 'pending')::int as m4_pending,
  -- M6: returning customer share (by applications)
  (select count(*) from public.lead_applications a join public.leads l2 on l2.id = a.lead_id
     where (a.received_at at time zone 'Asia/Tashkent')::date = b.day and l2.room_id is not distinct from b.room_id
       and a.dedup_result = 'returning_customer')::int as m6_returning,
  (select count(*) from public.lead_applications a join public.leads l2 on l2.id = a.lead_id
     where (a.received_at at time zone 'Asia/Tashkent')::date = b.day and l2.room_id is not distinct from b.room_id)::int as m6_total
from base b
group by b.day, b.room_id;

grant select on public.v_leads, public.v_queue, public.v_batch_stats, public.v_operator_stats, public.v_daily_metrics to authenticated;
