-- Backend plan step 3: how long leads stay in each stage, from the stage history (lead_events).
-- A stay starts when the lead enters a stage (its creation for the first one) and ends at the next stage change.
-- Only finished stays that started in the period count. Security invoker: RLS decides whose leads (operator: own).

create index if not exists lead_events_stage_idx on public.lead_events (lead_id, created_at) where kind = 'stage';

create or replace function public.stage_times(p_from date, p_to date)
returns table (stage public.lead_stage, stints int, avg_hours numeric, median_hours numeric)
language sql stable security invoker set search_path = '' as $$
  with ev as (
    select l.id as lead_id,
      coalesce((select e.from_stage from public.lead_events e
                where e.lead_id = l.id and e.kind = 'stage' order by e.created_at, e.id limit 1), l.stage) as stage,
      l.created_at as enter_at, 0::bigint as seq
    from public.leads l
    where l.pipeline = 'lidlar'
    union all
    select e.lead_id, e.to_stage, e.created_at, e.id
    from public.lead_events e join public.leads l on l.id = e.lead_id
    where e.kind = 'stage' and e.to_stage is not null and l.pipeline = 'lidlar'
  ), st as (
    select ev.stage, ev.enter_at,
      lead(ev.enter_at) over (partition by ev.lead_id order by ev.enter_at, ev.seq) as exit_at
    from ev
  ), h as (
    select st.stage, extract(epoch from st.exit_at - st.enter_at) / 3600 as hours
    from st
    where st.exit_at is not null
      and st.enter_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and st.enter_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
  )
  select h.stage, count(*)::int, round(avg(h.hours)::numeric, 1),
    round((percentile_cont(0.5) within group (order by h.hours))::numeric, 1)
  from h group by h.stage;
$$;

revoke execute on function public.stage_times(date, date) from public, anon;
grant execute on function public.stage_times(date, date) to authenticated;
