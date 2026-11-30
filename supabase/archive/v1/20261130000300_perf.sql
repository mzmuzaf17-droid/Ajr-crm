-- Performance at 100 000+ leads (AC-95).
-- 1) RLS on leads: role/room/uid are evaluated once per query (initplans) instead of per row, so indexes
--    on (room_id, …) and (assigned_to, …) are used. Same rule as lead_visible() (spec 3).
drop policy if exists leads_read on public.leads;
create policy leads_read on public.leads for select to authenticated using (
  (select public.current_app_role()) in ('admin', 'director')
  or ((select public.current_app_role()) = 'manager' and room_id = (select public.current_room_id()))
  or ((select public.current_app_role()) = 'operator' and assigned_to = (select auth.uid()))
);

-- 2) Daily metrics: application counts are aggregated once and joined, not recounted per day and room.
create or replace view public.v_daily_metrics with (security_invoker = true) as
with base as (
  select l.*, (l.created_at at time zone 'Asia/Tashkent')::date as day
  from public.leads l
),
apps as (
  select (a.received_at at time zone 'Asia/Tashkent')::date as day, l2.room_id,
         count(*) filter (where a.dedup_result = 'returning_customer')::int as returning_n,
         count(*)::int as total_n
  from public.lead_applications a join public.leads l2 on l2.id = a.lead_id
  group by 1, 2
),
agg as (
  select
    b.day,
    b.room_id,
    count(*)::int as leads_total,
    round(avg(extract(epoch from b.first_attempt_at - b.created_at) / 60) filter (where b.first_attempt_at is not null))::int as m1_avg_minutes,
    round((percentile_cont(0.9) within group (order by extract(epoch from b.first_attempt_at - b.created_at) / 60))::numeric)::int as m1_p90_minutes,
    count(*) filter (where b.attempts_count = 0 and b.created_at < now() - interval '24 hours')::int as m2_lost,
    count(*) filter (where b.stage in ('callback', 'ordered') or b.lost_kind = 'refused')::int as m3_talked,
    case when count(*) > 0 then round(100.0 * count(*) filter (where b.stage in ('callback', 'ordered') or b.lost_kind = 'refused') / count(*))::int else 0 end as m3_pct,
    count(*) filter (where b.order_review = 'confirmed')::int as m4_orders,
    coalesce(sum(b.order_total) filter (where b.order_review = 'confirmed'), 0)::bigint as m4_sum,
    count(*) filter (where b.order_review = 'pending')::int as m4_pending
  from base b
  group by b.day, b.room_id
)
select agg.day, agg.room_id, agg.leads_total, agg.m1_avg_minutes, agg.m1_p90_minutes, agg.m2_lost, agg.m3_talked, agg.m3_pct,
       agg.m4_orders, agg.m4_sum, agg.m4_pending,
       coalesce(apps.returning_n, 0) as m6_returning,
       coalesce(apps.total_n, 0) as m6_total
from agg left join apps on apps.day = agg.day and apps.room_id is not distinct from agg.room_id;

-- 3) Indexes the screens filter and sort by.
create index if not exists leads_room_created_idx on public.leads (room_id, created_at desc);
create index if not exists leads_assignee_activity_idx on public.leads (assigned_to, last_activity_at);
create index if not exists tasks_lead_open_idx on public.tasks (lead_id, due_at) where status = 'open';
create index if not exists lead_items_lead_idx on public.lead_items (lead_id);
