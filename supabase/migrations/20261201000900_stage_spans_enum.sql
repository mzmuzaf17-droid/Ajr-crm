-- v_stage_spans: compare event kinds as the enum again (the 'stage_undone' value is committed now), so the
-- partial index on stage events applies (funnel 0.46 s -> back to ~0.2 s at 100 000 leads).

create or replace view public.v_stage_spans with (security_invoker = true) as
with entries as (
  select l.id as lead_id, l.room_id, l.assigned_to, l.created_at as lead_created_at,
         'new'::public.lead_stage as stage, l.created_at as entered_at, 0::bigint as seq
  from public.leads l
  union all
  select e.lead_id, l.room_id, l.assigned_to, l.created_at,
         case when e.kind in ('stage_changed', 'stage_undone') then (e.data ->> 'to')::public.lead_stage
              when e.kind = 'reopened' then 'no_answer'::public.lead_stage
              else 'callback'::public.lead_stage end,
         e.created_at, e.seq
  from public.lead_events e join public.leads l on l.id = e.lead_id
  where e.kind in ('stage_changed', 'stage_undone', 'reopened', 'order_rejected')
)
select lead_id, room_id, assigned_to, lead_created_at, stage, entered_at, seq,
       lead(entered_at) over w as left_at,
       lead(stage) over w as next_stage
from entries
window w as (partition by lead_id order by entered_at, seq);

drop index if exists public.lead_events_stage_idx;
create index lead_events_stage_idx on public.lead_events (lead_id, created_at, seq)
  where kind in ('stage_changed', 'stage_undone', 'reopened', 'order_rejected');
