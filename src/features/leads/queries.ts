import 'server-only';
import type { Tx } from '@/lib/db';
import type { LostReason, SourceKind, Stage, TaskKind } from '@/lib/labels';
import { STAGES } from '@/lib/labels';

export interface LeadRow {
  id: string;
  stage: Stage;
  attempts: number;
  full_name: string;
  phone_masked: string;
  phone_e164: string;
  owner_name: string | null;
  region: string | null;
  address: string | null;
  product_id: string | null;
  product_name: string | null;
  source_name: string;
  source_kind: SourceKind;
  note: string | null;
  is_repeat: boolean;
  is_open: boolean;
  created_at: Date;
  stage_changed_at: Date;
  next_due: Date | null;
  next_task_kind: TaskKind | null;
  order_total: number | null;
  lost_reason: LostReason | null;
  lost_note: string | null;
}

export interface LeadFilter {
  q?: string;
  stage?: Stage;
  source?: string;
  product?: string;
  from?: string;
  to?: string;
  /** owner id, or 'none' for unassigned (ROP / admin) */
  owner?: string;
  /** lost reason of closed leads ("Sabablar") */
  reason?: LostReason;
}

export const REASONS: LostReason[] = ['expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other', 'wrong_number', 'duplicate'];

const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilter(sp: Record<string, string | string[] | undefined>): LeadFilter {
  const s = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string).trim() : '');
  const f: LeadFilter = {};
  if (s('q')) f.q = s('q').slice(0, 60);
  if ((STAGES as string[]).includes(s('etap'))) f.stage = s('etap') as Stage;
  if (UUID.test(s('manba'))) f.source = s('manba');
  if (UUID.test(s('mahsulot'))) f.product = s('mahsulot');
  if (DAY.test(s('dan'))) f.from = s('dan');
  if (DAY.test(s('gacha'))) f.to = s('gacha');
  if (UUID.test(s('masul')) || s('masul') === 'none') f.owner = s('masul');
  if ((REASONS as string[]).includes(s('sabab'))) f.reason = s('sabab') as LostReason;
  return f;
}

/** WHERE clause over v_leads for a filter; "Jami" uses the same clause (whole filter, not the page). */
export function where(f: LeadFilter, params: unknown[]): string {
  const w: string[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.q) {
    const digits = f.q.replace(/\D/g, '');
    if (digits.length >= 9) w.push(`id in (select public.find_leads_by_phone(${p(f.q)}))`);
    else if (digits.length === 4 && digits === f.q.replace(/\s/g, '')) w.push(`phone_last4 = ${p(digits)}`);
    else w.push(`full_name ilike ${p(`%${f.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)}`);
  }
  if (f.stage) w.push(`stage = ${p(f.stage)}`);
  if (f.source) w.push(`source_id = ${p(f.source)}`);
  if (f.product) w.push(`product_id = ${p(f.product)}`);
  if (f.owner === 'none') w.push('owner_id is null');
  else if (f.owner) w.push(`owner_id = ${p(f.owner)}`);
  if (f.reason) w.push(`lost_reason = ${p(f.reason)}`);
  if (f.from) w.push(`created_at >= (${p(f.from)}::date::timestamp at time zone 'Asia/Tashkent')`);
  if (f.to) w.push(`created_at < ((${p(f.to)}::date + 1)::timestamp at time zone 'Asia/Tashkent')`);
  return w.length ? `where ${w.join(' and ')}` : '';
}

export const LEAD_COLS = `id, stage, attempts, full_name, phone_masked, phone_e164, owner_name, region, address, product_id, product_name, source_name, source_kind,
  note, is_repeat, is_open, created_at, stage_changed_at, next_due, next_task_kind, order_total, lost_reason, lost_note`;

export async function listLeads(tx: Tx, f: LeadFilter, page: number, size = 50) {
  const params: unknown[] = [];
  const w = where(f, params);
  const [[total], rows] = await Promise.all([
    tx.q<{ n: number }>(`select count(*)::int as n from public.v_leads ${w}`, params),
    tx.q<LeadRow>(
      `select ${LEAD_COLS} from public.v_leads ${w} order by created_at desc limit ${size} offset ${(page - 1) * size}`,
      params,
    ),
  ]);
  return { total: total?.n ?? 0, rows };
}

/** Kanban: per stage, count over the whole filter + the first cards (closed stages included, no time limit). */
export async function kanbanLeads(tx: Tx, f: LeadFilter, perColumn = 60) {
  const params: unknown[] = [];
  const w = where(f, params);
  const scope = w;
  const [counts, rows] = await Promise.all([
    tx.q<{ stage: Stage; n: number }>(`select stage, count(*)::int as n from public.v_leads ${scope} group by stage`, params),
    tx.q<LeadRow>(
    `select * from (
       select ${LEAD_COLS}, row_number() over (partition by stage order by
         case when is_open then coalesce(next_due, created_at) end asc nulls last, stage_changed_at desc) as rn
       from public.v_leads ${scope}
     ) x where rn <= ${perColumn}`,
      params,
    ),
  ]);
  const byStage = Object.fromEntries(STAGES.map((s) => [s, { count: 0, rows: [] as LeadRow[] }])) as Record<
    Stage,
    { count: number; rows: LeadRow[] }
  >;
  for (const c of counts) byStage[c.stage].count = c.n;
  for (const r of rows) byStage[r.stage].rows.push(r);
  return byStage;
}

export interface EventRow {
  id: number;
  kind: string;
  from_stage: Stage | null;
  to_stage: Stage | null;
  note: string | null;
  data: Record<string, unknown> | null;
  created_at: Date;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  pinned_at: Date | null;
}

export interface CardLead extends LeadRow {
  customer_id: string;
  assigned_at: Date | null;
  first_call_at: Date | null;
  order_id: string | null;
}

export interface Profile {
  for_whom: string | null;
  age: number | null;
  gender: string | null;
  problem: string | null;
  since: string | null;
  previous_product: string | null;
  chronic: string | null;
  pregnancy: string | null;
  allergy: string | null;
}

/** Everything the full-page client card (design B2) shows. */
export async function leadCard(tx: Tx, id: string) {
  if (!UUID.test(id)) return null;
  const [lead] = await tx.q<CardLead>(
    `select ${LEAD_COLS}, customer_id, assigned_at, first_call_at, order_id from public.v_leads where id = $1`,
    [id],
  );
  if (!lead) return null;
  type Order = { total: number; address: string | null; delivery_date: string | null; note: string | null };
  const [events, [profile], items, [order], [prev], [task]] = await Promise.all([
    tx.q<EventRow>(
      `select id, kind, from_stage, to_stage, note, data, created_at, actor_id, actor_name, actor_role, pinned_at
       from public.v_lead_events where lead_id = $1 order by created_at, id limit 300`,
      [id],
    ),
    tx.q<Profile>(
      `select for_whom, age, gender, problem, since, previous_product, chronic, pregnancy, allergy from public.customer_profile where customer_id = $1`,
      [lead.customer_id],
    ),
    lead.order_id
      ? tx.q<{ name: string; qty: number }>(
          `select p.name, i.qty from public.order_items i join public.products p on p.id = i.product_id where i.order_id = $1 order by p.sort`,
          [lead.order_id],
        )
      : Promise.resolve([] as { name: string; qty: number }[]),
    lead.order_id
      ? tx.q<Order>(`select total, address, delivery_date::text, note from public.orders where id = $1`, [lead.order_id])
      : Promise.resolve([] as Order[]),
    tx.q<{ n: number; sum: number }>(
      `select count(*)::int as n, coalesce(sum(order_total), 0)::bigint as sum from public.v_leads where customer_id = $1 and id <> $2 and order_id is not null`,
      [lead.customer_id, id],
    ),
    tx.q<{ id: string; kind: string; title: string | null; due_at: Date }>(
      `select id, kind, title, due_at from public.tasks where lead_id = $1 and done_at is null and canceled_at is null order by due_at limit 1`,
      [id],
    ),
  ]);
  return { lead, events, profile: profile ?? null, items, order: order ?? null, previous: prev!, task: task ?? null };
}

/** Prev / next lead inside the same filter (list order), for "3 / 46" on the card. */
export async function neighbours(tx: Tx, f: LeadFilter, id: string) {
  const params: unknown[] = [];
  const w = where(f, params);
  const rows = await tx.q<{ id: string }>(`select id from public.v_leads ${w} order by created_at desc limit 2000`, params);
  const i = rows.findIndex((r) => r.id === id);
  return { index: i, total: rows.length, prev: i > 0 ? rows[i - 1]!.id : null, next: i >= 0 && i < rows.length - 1 ? rows[i + 1]!.id : null };
}

export async function filterOptions(tx: Tx) {
  const [sources, products, operators] = await Promise.all([
    tx.q<{ id: string; name: string }>('select id, name from public.sources order by created_at'),
    tx.q<{ id: string; name: string; price: number }>('select id, name, price from public.products where is_active order by sort, name'),
    tx.q<{ id: string; name: string }>(`select id, full_name as name from public.users where role = 'operator' and is_active order by full_name`),
  ]);
  return { sources, products, operators };
}

/** "Sabablar": how many closed leads per lost reason, over the filter without the reason itself. */
export async function reasonCounts(tx: Tx, f: LeadFilter) {
  const params: unknown[] = [];
  const w = where({ ...f, reason: undefined }, params);
  const rows = await tx.q<{ reason: LostReason; n: number }>(
    `select lost_reason as reason, count(*)::int as n from public.v_leads ${w ? `${w} and` : 'where'} lost_reason is not null group by 1 order by 2 desc`,
    params,
  );
  return rows;
}

/** Ctrl+K: a few leads by name or phone. */
export async function quickSearch(tx: Tx, q: string) {
  const params: unknown[] = [];
  const w = where({ q }, params);
  return tx.q<{ id: string; full_name: string; phone_e164: string; stage: Stage; product_name: string | null }>(
    `select id, full_name, phone_e164, stage, product_name from public.v_leads ${w} order by created_at desc limit 8`,
    params,
  );
}
