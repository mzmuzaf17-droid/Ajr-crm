-- AC-110 at 100 000 leads: computing work minutes per row in the report took ~65 s.
-- Store them once, when the first call attempt is logged; the report only sums them.

alter table public.leads add column speed_work_minutes numeric;

create or replace function app_private.leads_speed() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.first_attempt_at is not null and (old.first_attempt_at is null or new.first_attempt_at <> old.first_attempt_at) then
    new.speed_work_minutes := public.work_minutes(new.created_at, new.first_attempt_at);
  end if;
  return new;
end
$$;
revoke execute on function app_private.leads_speed() from public;
create trigger leads_speed before update of first_attempt_at on public.leads
  for each row execute function app_private.leads_speed();

update public.leads set speed_work_minutes = public.work_minutes(created_at, first_attempt_at)
where first_attempt_at is not null;

create index leads_created_day_idx on public.leads (((created_at at time zone 'Asia/Tashkent')::date), room_id);

create or replace view public.v_lead_speed with (security_invoker = true) as
select l.id, l.room_id, l.assigned_to, l.created_at, l.first_attempt_at, l.stage,
       l.speed_work_minutes as work_minutes
from public.leads l;
