import 'server-only';
import type { Tx } from '@/lib/db/driver';
import type { TaskKind } from '@/lib/labels';

export interface Notifications {
  overdue: number;
  newLeads: number;
  items: { id: string; lead_id: string | null; kind: TaskKind; title: string | null; due_at: string; full_name: string | null }[];
}

/** Bell in the top bar: overdue tasks and new leads waiting for the first call (same views as the dashboard). */
export async function loadNotifications(tx: Tx): Promise<Notifications> {
  const [[c], items] = await Promise.all([
    tx.q<{ overdue: number; new_leads: number }>(
      `select (select count(*) from public.v_tasks where bucket = 'overdue')::int as overdue,
              (select count(*) from public.v_leads where stage = 'new' and pipeline = 'lidlar')::int as new_leads`,
    ),
    tx.q<Notifications['items'][number]>(
      `select id, lead_id, kind, title, due_at, full_name from public.v_tasks where bucket = 'overdue' order by due_at limit 6`,
    ),
  ]);
  return {
    overdue: c!.overdue,
    newLeads: c!.new_leads,
    items: items.map((i) => ({ ...i, due_at: new Date(i.due_at).toISOString() })),
  };
}
