import 'server-only';
import type { Tx } from '@/lib/db/driver';
import type { Role, Stage } from '@/lib/labels';

/** A new lead waiting for the first call, as a line of "Xabarlar". */
export interface NewLead {
  id: string;
  full_name: string;
  /** when it came to me: created, or given to me later */
  at: string;
  unread: boolean;
}

/** What the side panel and "Xabarlar" show besides the messages of colleagues. */
export interface News {
  /** late tasks */
  overdue: number;
  /** all leads in "Yangi lead" */
  newLeads: number;
  /** applications that gave no lead (18.3); for an operator always 0 */
  applications: number;
  /** new leads not called within 15 working minutes (B4.2) */
  lateCalls: number;
  /** of them, the ones that came after "Hammasi o‘qildi" */
  unseen: number;
  /** the newest of them */
  leads: NewLead[];
  /** orders waiting for the ROP's answer (B1.4); an operator has none to answer */
  toApprove: number;
  /** "Oxirgi ochilganlar" */
  recent: { id: string; full_name: string; stage: Stage }[];
  /** "Oy rejasi" of an operator; `progress` is null when there is no plan this month */
  plan: { progress: number | null; today: number } | null;
}

/** The logistics works with orders only: no leads, tasks, talks or plan. */
export const NO_NEWS: News = {
  overdue: 0,
  newLeads: 0,
  applications: 0,
  lateCalls: 0,
  unseen: 0,
  leads: [],
  toApprove: 0,
  recent: [],
  plan: null,
};

/** New leads shown one by one; the rest is one line ("Yana 6 ta mijoz…"). */
const SHOWN = 3;

export async function loadNews(tx: Tx, me: { id: string; role: Role }, recentIds: string[]): Promise<News> {
  const [[late], leads, recent, [plan], [calls], [failed], [approve]] = await Promise.all([
    tx.q<{ n: number }>(`select count(*)::int as n from public.v_tasks where bucket = 'overdue'`),
    tx.q<{ id: string; full_name: string; at: Date; unread: boolean; n: number; unseen: number }>(
      `select id, full_name, at, unread, count(*) over ()::int as n, count(*) filter (where unread) over ()::int as unseen
         from (select l.id, l.full_name, l.at, l.at > coalesce(u.messages_seen_at, '-infinity') as unread
                 from (select id, full_name, greatest(created_at, assigned_at) as at
                         from public.v_leads where stage = 'new' and pipeline = 'lidlar') l
                cross join (select messages_seen_at from public.users where id = $1) u) x
        order by at desc, id limit ${SHOWN}`,
      [me.id],
    ),
    recentIds.length
      ? tx.q<News['recent'][number]>(
          `select id, full_name, stage from public.v_leads where id = any($1::uuid[])
            order by array_position($1::uuid[], id)`,
          [recentIds],
        )
      : [],
    me.role === 'operator'
      ? tx.q<{ progress: number | null; today: number }>(
          `select (p ->> 'progress')::int as progress, (p ->> 'sold_today')::bigint as today from public.plan_status() p`,
        )
      : [],
    tx.q<{ n: number }>(
      `select count(*)::int as n from public.v_first_call where stage = 'new' and state = 'late' and first_call_at is null`,
    ),
    me.role === 'operator' ? [] : tx.q<{ n: number }>('select public.failed_applications_count() as n'),
    me.role === 'operator'
      ? []
      : tx.q<{ n: number }>(`select count(*)::int as n from public.v_order_desk where step = 'waiting'`),
  ]);
  return {
    overdue: late!.n,
    newLeads: leads[0]?.n ?? 0,
    lateCalls: calls!.n,
    applications: failed?.n ?? 0,
    unseen: leads[0]?.unseen ?? 0,
    leads: leads.map((l) => ({
      id: l.id,
      full_name: l.full_name,
      at: new Date(l.at).toISOString(),
      unread: l.unread,
    })),
    toApprove: approve?.n ?? 0,
    recent,
    plan: plan ? { progress: plan.progress, today: Number(plan.today) } : null,
  };
}
