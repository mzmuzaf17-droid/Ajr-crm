-- B4.2 (docs/loyiha.md 17), Muzaffar 2026-12-25: a new lead is called within 15 working minutes.
-- Working time: 09:00-21:00 (two shifts), Tashkent, on the working days of the room.

-- The moment 15 working minutes after p_from. Eight days ahead always hold a working day.
create function public.first_call_deadline(p_from timestamptz, p_workdays smallint[]) returns timestamptz
language plpgsql stable set search_path = '' as $$
declare
  v_at timestamp := p_from at time zone 'Asia/Tashkent';
  v_days smallint[] := coalesce(nullif(p_workdays, '{}'), '{1,2,3,4,5,6}');
  v_left interval := '15 minutes';
  v_day date := v_at::date;
  v_opens timestamp;
  v_closes timestamp;
begin
  for i in 0..8 loop
    if extract(isodow from v_day)::smallint = any(v_days) then
      v_opens := greatest(v_at, v_day + time '09:00');
      v_closes := v_day + time '21:00';
      if v_opens + v_left <= v_closes then
        return (v_opens + v_left) at time zone 'Asia/Tashkent';
      elsif v_opens < v_closes then
        v_left := v_left - (v_closes - v_opens);
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  return null;
end
$$;
revoke execute on function public.first_call_deadline(timestamptz, smallint[]) from public, anon;
grant execute on function public.first_call_deadline(timestamptz, smallint[]) to authenticated;

-- One row per lead that needed a first call: not "Baza", not from an Excel file, not closed without a call (a double).
-- The first call is the earlier of the written result and the call itself, when telephony reports it:
-- a long talk begun in time is not late.
-- state: ok = called in time; late = called late, or still not called after the deadline; waiting = there is time.
create view public.v_first_call with (security_invoker = true) as
select x.*,
  case
    when x.first_call_at <= x.deadline then 'ok'
    when x.first_call_at is not null or now() > x.deadline then 'late'
    else 'waiting'
  end as state
from (
  select l.id as lead_id, l.owner_id, l.source_id, l.product_id, l.stage, l.created_at, least(l.first_call_at, t.at) as first_call_at,
    public.first_call_deadline(l.created_at, r.workdays) as deadline
  from public.leads l
  join public.sources s on s.id = l.source_id
  left join public.rooms r on r.id = l.room_id
  left join lateral (
    select min(k.started_at) as at from public.calls k
    where k.lead_id = l.id and (k.direction = 'out' or k.status = 'answered')
  ) t on true
  where l.pipeline = 'lidlar' and s.public_key <> 'internal-import'
    and (l.first_call_at is not null or l.stage = 'new')
) x;
revoke all on public.v_first_call from public, anon, authenticated;
grant select on public.v_first_call to authenticated;

-- Leads that came in [p_from, p_to] (Tashkent dates), whole filter and by operator (the one who has the lead now).
create function public.first_call_report(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with f as materialized (
    select owner_id, state from public.v_first_call
    where created_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and created_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or source_id = p_source)
      and (p_product is null or product_id = p_product)
  ),
  g as (
    select f.owner_id, 
      case when f.owner_id is null then 'Biriktirilmagan' else coalesce(u.full_name, 'Noma’lum') end as name,
      count(*) filter (where state = 'ok') as ok, count(*) filter (where state = 'late') as late,
      count(*) filter (where state = 'waiting') as waiting
    from f left join public.users u on u.id = f.owner_id group by f.owner_id, u.full_name
  )
  select jsonb_build_object(
    'ok', coalesce(sum(ok), 0), 'late', coalesce(sum(late), 0), 'waiting', coalesce(sum(waiting), 0),
    'rows', coalesce(jsonb_agg(jsonb_build_object('key', owner_id, 'name', name, 'ok', ok, 'late', late,
      'waiting', waiting) order by late desc, ok desc, name), '[]'::jsonb))
  from g
$$;
revoke execute on function public.first_call_report(date, date, uuid, uuid) from public, anon;
grant execute on function public.first_call_report(date, date, uuid, uuid) to authenticated;
