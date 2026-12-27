-- U42 (docs/loyiha.md): "Vazifalar" as a queue: how much is done today and how the calls of a client went. Only additions.

create index tasks_done_idx on public.tasks (done_at) where done_at is not null;

-- Finished today (Asia/Tashkent). Whose tasks they are is decided by tasks_read, the same as for v_tasks.
create view public.v_tasks_done_today with (security_invoker = true) as
select t.id, t.lead_id, t.kind, t.done_at
from public.tasks t
where t.done_at >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent');

create view public.v_lead_calls with (security_invoker = true) as
select c.lead_id, count(*)::int as calls, (count(*) filter (where c.status = 'answered'))::int as answered
from public.calls c
where c.lead_id is not null
group by c.lead_id;

revoke all on public.v_tasks_done_today, public.v_lead_calls from public, anon, authenticated;
grant select on public.v_tasks_done_today, public.v_lead_calls to authenticated;
