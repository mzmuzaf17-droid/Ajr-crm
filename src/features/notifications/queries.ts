import 'server-only';
import type { Tx } from '@/lib/db/driver';
import type { TaskKind } from '@/lib/labels';

export interface Notifications {
  overdue: number;
  newLeads: number;
  /** new leads nobody called within the SLA minutes (rule 4) */
  lateLeads: number;
  /** call tasks the SLA days past their time (rule 5) */
  staleCallbacks: number;
  sla: { minutes: number; days: number };
  items: {
    id: string;
    lead_id: string | null;
    kind: TaskKind;
    title: string | null;
    due_at: string;
    full_name: string | null;
  }[];
}

/** Bell in the top bar: overdue tasks and new leads waiting for the first call (same views as the dashboard). */
export async function loadNotifications(tx: Tx): Promise<Notifications> {
  const [[c], items] = await Promise.all([
    tx.q<{ overdue: number; new_leads: number; late_leads: number; stale: number; minutes: number; days: number }>(
      `select s.response_minutes as minutes, s.callback_days as days,
              (select count(*) from public.v_tasks where bucket = 'overdue')::int as overdue,
              (select count(*) from public.v_leads where stage = 'new' and pipeline = 'lidlar')::int as new_leads,
              (select count(*) from public.v_leads where stage = 'new' and pipeline = 'lidlar' and first_call_at is null
                 and created_at < now() - s.response_minutes * interval '1 minute')::int as late_leads,
              (select count(*) from public.v_tasks where bucket = 'overdue' and lead_id is not null and kind <> 'other'
                 and due_at < now() - s.callback_days * interval '1 day')::int as stale
       from public.sla_limits() s`,
    ),
    tx.q<Notifications['items'][number]>(
      `select id, lead_id, kind, title, due_at, full_name from public.v_tasks where bucket = 'overdue' order by due_at limit 6`,
    ),
  ]);
  return {
    overdue: c!.overdue,
    newLeads: c!.new_leads,
    lateLeads: c!.late_leads,
    staleCallbacks: c!.stale,
    sla: { minutes: c!.minutes, days: c!.days },
    items: items.map((i) => ({ ...i, due_at: new Date(i.due_at).toISOString() })),
  };
}
