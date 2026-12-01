-- D5: best time to call. Every stage change made by a person after a call counts as one call:
-- picked up = the client answered (anything but Ko'tarmadi / Spam), sold = Zakaz.
-- Security invoker: each user counts only the leads they may see (operator — own, ROP — room).
create or replace function public.call_times(p_from date, p_to date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with calls as (
    select
      extract(isodow from e.created_at at time zone 'Asia/Tashkent')::int as dow,
      extract(hour from e.created_at at time zone 'Asia/Tashkent')::int as hour,
      e.to_stage not in ('no_answer', 'invalid') as picked,
      e.to_stage = 'confirmed' as sold
    from public.lead_events e
    where e.kind in ('stage', 'order') and e.actor_id is not null
      and e.to_stage is distinct from 'new'
      and coalesce(e.data ->> 'reason', '') <> 'duplicate'
      and e.created_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and e.created_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
  )
  select jsonb_build_object('cells', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'calls', n, 'picked', p, 'sold', s) order by dow, hour)
    from (select dow, hour, count(*)::int as n, count(*) filter (where picked)::int as p, count(*) filter (where sold)::int as s
          from calls group by dow, hour) x
  ), '[]'::jsonb))
$$;

revoke execute on function public.call_times(date, date) from public, anon;
grant execute on function public.call_times(date, date) to authenticated;
