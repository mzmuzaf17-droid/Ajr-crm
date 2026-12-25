-- Lock order: customer, lead, task (docs/loyiha.md 7). reschedule_task() and complete_task()
-- took the task first and the lead only afterwards (its history needs a key share of the lead), so together with
-- change_stage() or close_task() on the same client one of the two people got "deadlock detected".

-- As before; the lead comes first, with the same key share that the history takes later. Not a stronger lock:
-- hand_out() skips leads locked for a change, and moving a task must not take a lead out of its turn.
create or replace function app_private.task_for_change(p_task uuid) returns public.tasks
language plpgsql set search_path = '' as $$
declare
  t public.tasks;
begin
  perform 1 from public.leads where id = (select lead_id from public.tasks where id = p_task) for key share;
  select * into t from public.tasks where id = p_task for update;
  if not found
     or (t.lead_id is not null and not public.can_see_lead(t.lead_id))
     or (t.lead_id is null and public.current_app_role() <> 'admin' and t.assignee_id is distinct from auth.uid() and t.assignee_id is not null) then
    perform app_private.fail('NOT_FOUND', 'Vazifa topilmadi');
  end if;
  if t.done_at is not null or t.canceled_at is not null then
    perform app_private.fail('TASK_CLOSED', 'Vazifa allaqachon yopilgan');
  end if;
  return t;
end
$$;
