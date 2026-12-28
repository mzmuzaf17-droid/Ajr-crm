import 'server-only';
import type { ReturnReason } from '@/features/delivery/rules';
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

/** B1.5: an order the courier brought back (Atkaz), as a line of "Xabarlar", with what the operator needs to know. */
export interface AtkazNews {
  /** the lead */
  id: string;
  full_name: string;
  items: string;
  total: number;
  reason: ReturnReason | null;
  courier: string | null;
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
  /** B1.5: Atkaz of the last 3 days on my leads (operator) or my room (ROP), newest first, and how many are unseen */
  atkaz: AtkazNews[];
  atkazCount: number;
  atkazUnseen: number;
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
  atkaz: [],
  atkazCount: 0,
  atkazUnseen: 0,
  toApprove: 0,
  recent: [],
  plan: null,
};

/** New leads shown one by one; the rest is one line ("Yana 6 ta mijoz…"). */
const SHOWN = 3;

export async function loadNews(tx: Tx, me: { id: string; role: Role }, recentIds: string[]): Promise<News> {
  const [, [late], leads, recent, [plan], [calls], [failed], [approve], atkaz] = await Promise.all([
    // 18.4: somebody's days off are over — the leads that waited are given out first, then counted below.
    tx.q('select public.end_days_off()'),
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
    me.role === 'operator' || me.role === 'rop'
      ? tx.q<Omit<AtkazNews, 'at'> & { at: Date; n: number; unseen: number }>(
          `select id, full_name, items, total, reason, courier, at, unread,
                  count(*) over ()::int as n, count(*) filter (where unread) over ()::int as unseen
             from (select o.lead_id as id, o.full_name, o.items, o.total::float8 as total, o.return_reason as reason,
                          o.courier_name as courier, o.returned_at as at,
                          o.returned_at > coalesce(u.messages_seen_at, '-infinity') as unread
                     from public.v_order_list o
                    cross join (select messages_seen_at from public.users where id = $1) u
                    where o.delivery_state = 'returned' and o.returned_at >= now() - interval '3 days') x
            order by at desc, id limit ${SHOWN}`,
          [me.id],
        )
      : [],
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
    atkaz: atkaz.map((a) => ({
      id: a.id,
      full_name: a.full_name,
      items: a.items,
      total: a.total,
      reason: a.reason,
      courier: a.courier,
      at: new Date(a.at).toISOString(),
      unread: a.unread,
    })),
    atkazCount: atkaz[0]?.n ?? 0,
    atkazUnseen: atkaz[0]?.unseen ?? 0,
    toApprove: approve?.n ?? 0,
    recent,
    plan: plan ? { progress: plan.progress, today: Number(plan.today) } : null,
  };
}
