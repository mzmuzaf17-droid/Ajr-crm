import 'server-only';
import type { Tx } from '@/lib/db';
import type { LostReason, SourceKind, Stage, TaskKind } from '@/lib/labels';
import { isCustomStage, STAGES } from '@/lib/labels';

export type Pipeline = 'lidlar' | 'baza';

export const QUEUE_LABELS = {
  kechikkan: 'Kechikkan',
  bugun: 'Bugun',
  keyin: 'Keyingi kunlar',
  rejasiz: 'Vazifasiz',
  biriktirilmagan: 'Biriktirilmagan',
} as const;
export type LeadQueue = keyof typeof QUEUE_LABELS;
const TOMORROW = "((now() at time zone 'Asia/Tashkent')::date + 1)::timestamp at time zone 'Asia/Tashkent'";
const QUEUE_RULE: Record<LeadQueue, string> = {
  kechikkan: 'next_due < now()',
  bugun: `next_due >= now() and next_due < (${TOMORROW})`,
  keyin: `next_due >= (${TOMORROW})`,
  rejasiz: 'next_due is null',
  biriktirilmagan: 'owner_id is null',
};
const leadOrder = (f: LeadFilter) =>
  f.queue ? 'next_due asc nulls last, created_at asc, id asc' : 'created_at desc, id desc';

export interface LeadRow {
  pipeline: Pipeline;
  stage_version: number;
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
  /** the admin's list name of the refusal reason */
  loss_reason_name: string | null;
}

export interface LeadFilter {
  pipeline?: Pipeline;
  queue?: LeadQueue;
  q?: string;
  stage?: Stage;
  source?: string;
  product?: string;
  from?: string;
  to?: string;
  /** owner id, or 'none' for unassigned (ROP / admin) */
  owner?: string;
  /** reason of closed leads ("Sabablar"): the admin's list id, or the old code when a lead has none */
  reason?: string;
}

export const REASONS: LostReason[] = [
  'expensive',
  'distrust',
  'not_needed',
  'bought_elsewhere',
  'other',
  'wrong_number',
  'duplicate',
];

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function parseFilter(sp: Record<string, string | string[] | undefined>): LeadFilter {
  const s = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string).trim() : '');
  const f: LeadFilter = {};
  const queue = s('navbat');
  if (Object.hasOwn(QUEUE_LABELS, queue)) f.queue = queue as LeadQueue;
  if (s('q')) f.q = s('q').slice(0, 60);
  if ((STAGES as string[]).includes(s('etap')) || isCustomStage(s('etap'))) f.stage = s('etap') as Stage;
  if (UUID.test(s('manba'))) f.source = s('manba');
  if (UUID.test(s('mahsulot'))) f.product = s('mahsulot');
  if (DAY.test(s('dan'))) f.from = s('dan');
  if (DAY.test(s('gacha'))) f.to = s('gacha');
  if (UUID.test(s('masul')) || s('masul') === 'none') f.owner = s('masul');
  if (UUID.test(s('sabab')) || (REASONS as string[]).includes(s('sabab'))) f.reason = s('sabab');
  return f;
}

/** WHERE clause over v_leads for a filter; "Jami" uses the same clause (whole filter, not the page). */
export function where(f: LeadFilter, params: unknown[]): string {
  const w: string[] = [];
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  if (f.pipeline) w.push(`pipeline = ${p(f.pipeline)}`);
  if (f.queue) w.push('is_open', QUEUE_RULE[f.queue]);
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
  if (f.reason)
    w.push(
      UUID.test(f.reason)
        ? `loss_reason_id = ${p(f.reason)}`
        : `loss_reason_id is null and lost_reason = ${p(f.reason)}`,
    );
  if (f.from) w.push(`created_at >= (${p(f.from)}::date::timestamp at time zone 'Asia/Tashkent')`);
  if (f.to) w.push(`created_at < ((${p(f.to)}::date + 1)::timestamp at time zone 'Asia/Tashkent')`);
  return w.length ? `where ${w.join(' and ')}` : '';
}

export const LEAD_COLS = `id, pipeline, stage_version, stage, attempts, full_name, phone_masked, phone_e164, owner_name, region, address, product_id, product_name, source_name, source_kind,
  note, is_repeat, is_open, created_at, stage_changed_at, next_due, next_task_kind, order_total, lost_reason, lost_note, loss_reason_name`;

export async function listLeads(tx: Tx, f: LeadFilter, page: number, size = 50) {
  const params: unknown[] = [];
  const w = where(f, params);
  const [[total], rows] = await Promise.all([
    tx.q<{ n: number }>(`select count(*)::int as n from public.v_leads ${w}`, params),
    tx.q<LeadRow>(
      `select ${LEAD_COLS} from public.v_leads ${w} order by ${leadOrder(f)} limit ${size} offset ${(page - 1) * size}`,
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
    tx.q<{ stage: Stage; n: number }>(
      `select stage, count(*)::int as n from public.v_leads ${scope} group by stage`,
      params,
    ),
    tx.q<LeadRow & { last_note: string | null }>(
      `select x.*, coalesce(n.note, x.note) as last_note from (
       select ${LEAD_COLS}, row_number() over (partition by stage order by
         case when is_open then coalesce(next_due, created_at) end asc nulls last, stage_changed_at desc) as rn
       from public.v_leads ${scope}
     ) x
     left join lateral (
       select e.note from public.v_lead_events e
       where e.lead_id = x.id and e.kind = 'note' and e.note is not null
       order by e.created_at desc, e.id desc limit 1
     ) n on true
     where x.rn <= ${perColumn}`,
      params,
    ),
  ]);
  const byStage = Object.fromEntries(
    STAGES.map((s) => [s, { count: 0, rows: [] as (LeadRow & { last_note: string | null })[] }]),
  ) as Record<Stage, { count: number; rows: (LeadRow & { last_note: string | null })[] }>;
  // An added stage may be missing from STAGES until this process has synced the admin's list.
  for (const c of counts) (byStage[c.stage] ??= { count: 0, rows: [] }).count = c.n;
  for (const r of rows) (byStage[r.stage] ??= { count: 0, rows: [] }).rows.push(r);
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

/** Admin-defined extra field with this lead's value (backend step 7). */
export interface ExtraField {
  code: string;
  label: string;
  kind: 'text' | 'number' | 'date' | 'select';
  options: string[];
  secret: boolean;
  value: string | null;
}

/** Everything the full-page client card (design B2) shows. */
export async function leadCard(tx: Tx, id: string) {
  if (!UUID.test(id)) return null;
  type Order = { total: number; address: string | null; delivery_date: string | null; note: string | null };
  type CardDetails = CardLead & {
    events: EventRow[];
    profile: Profile | null;
    extra: ExtraField[];
    items: { name: string; qty: number }[];
    order: Order | null;
    previous: { n: number; sum: number };
    task: { id: string; kind: string; title: string | null; due_at: Date } | null;
  };
  // One request to the database on the authenticated transaction instead of
  // a lead lookup followed by six round trips for its related rows.
  const [row] = await tx.q<CardDetails>(
    `with card as (select ${LEAD_COLS}, customer_id, assigned_at, first_call_at, order_id
                    from public.v_leads where id = $1)
     select c.*,
       (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at, e.id), '[]'::jsonb) from
         (select id, kind, from_stage, to_stage, note, data, created_at, actor_id, actor_name, actor_role, pinned_at
          from public.v_lead_events where lead_id = c.id order by created_at, id limit 300) e) as events,
       (select to_jsonb(p) from
         (select for_whom, age, gender, problem, since, previous_product, chronic, pregnancy, allergy
          from public.customer_profile where customer_id = c.customer_id) p) as profile,
       (select coalesce(jsonb_agg(jsonb_build_object('code', d.code, 'label', d.label, 'kind', d.kind,
            'options', d.options, 'secret', d.is_secret, 'value', l.extra ->> d.code) order by d.sort, d.label), '[]'::jsonb)
          from public.field_defs d, public.leads l where l.id = c.id and d.is_active) as extra,
       (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'qty', i.qty) order by p.sort, p.id), '[]'::jsonb)
          from public.order_items i join public.products p on p.id = i.product_id
          where i.order_id = c.order_id) as items,
       (select to_jsonb(o) from
         (select total, address, delivery_date::text, note from public.orders where id = c.order_id) o) as "order",
       (select jsonb_build_object('n', count(*)::int, 'sum', coalesce(sum(order_total), 0)::bigint)
          from public.v_leads where customer_id = c.customer_id and id <> c.id and order_id is not null) as previous,
       (select to_jsonb(t) from (select id, kind, title, due_at from public.tasks
          where lead_id = c.id and done_at is null and canceled_at is null order by due_at, id limit 1) t) as task
      from card c`,
    [id],
  );
  if (!row) return null;
  const { events, profile, extra, items, order, previous, task, ...lead } = row;
  // JSON timestamps are strings; match the driver's normal timestamp decoding.
  for (const event of events) {
    event.created_at = new Date(event.created_at);
    if (event.pinned_at) event.pinned_at = new Date(event.pinned_at);
  }
  if (task) task.due_at = new Date(task.due_at);
  return { lead, events, profile, extra, items, order, previous, task };
}

/** Prev / next lead inside the same filter; only return the matching row. */
export async function neighbours(tx: Tx, f: LeadFilter, id: string, samePipeline = false) {
  if (!UUID.test(id)) return { index: -1, total: 0, prev: null, next: null };
  const params: unknown[] = [];
  let w = where(f, params);
  params.push(id);
  if (samePipeline)
    w += `${w ? ' and' : 'where'} pipeline = (select pipeline from public.v_leads where id = $${params.length})`;
  const [row] = await tx.q<{ index: number; total: number; prev: string | null; next: string | null }>(
    `with scope as (
        select id, created_at, next_due from public.v_leads ${w} order by ${leadOrder(f)} limit 2000
      ), ranked as (
        select id, (row_number() over ordered - 1)::int as index, count(*) over ()::int as total,
          lag(id) over ordered as prev, lead(id) over ordered as next
        from scope window ordered as (order by ${leadOrder(f)})
      ) select index, total, prev, next from ranked where id = $${params.length}`,
    params,
  );
  return row ?? { index: -1, total: 0, prev: null, next: null };
}

/** Totals share the board’s filters and the signed-in operator/room's database visibility. */
export async function queueCounts(tx: Tx, f: LeadFilter) {
  const params: unknown[] = [];
  const w = where({ ...f, queue: undefined }, params);
  const [counts] = await tx.q<Record<LeadQueue, number>>(
    `select ${Object.entries(QUEUE_RULE)
      .map(([key, rule]) => `count(*) filter (where is_open and ${rule})::int as ${key}`)
      .join(', ')}
     from public.v_leads ${w}`,
    params,
  );
  return counts!;
}

export async function filterOptions(tx: Tx) {
  const [sources, products, operators] = await Promise.all([
    tx.q<{ id: string; name: string }>('select id, name from public.sources order by created_at'),
    tx.q<{ id: string; name: string; price: number }>(
      'select id, name, price from public.products where is_active order by sort, name',
    ),
    tx.q<{ id: string; name: string }>(
      `select id, full_name as name from public.users where role = 'operator' and is_active order by full_name`,
    ),
  ]);
  return { sources, products, operators };
}

/** "Sabablar": how many closed leads per lost reason, over the filter without the reason itself. */
export async function reasonCounts(tx: Tx, f: LeadFilter) {
  const params: unknown[] = [];
  const w = where({ ...f, reason: undefined }, params);
  const rows = await tx.q<{ reason: string; name: string | null; n: number }>(
    `select coalesce(loss_reason_id::text, lost_reason::text) as reason, min(loss_reason_name) as name, count(*)::int as n
     from public.v_leads ${w ? `${w} and` : 'where'} lost_reason is not null group by 1 order by 3 desc`,
    params,
  );
  return rows;
}

/** Ctrl+K: a few leads by name or phone. */
export async function quickSearch(tx: Tx, q: string) {
  const params: unknown[] = [];
  const w = where({ q }, params);
  return tx.q<{
    id: string;
    full_name: string;
    phone_e164: string;
    stage: Stage;
    product_name: string | null;
    pipeline: Pipeline;
  }>(
    `select id, full_name, phone_e164, stage, product_name, pipeline from public.v_leads ${w} order by created_at desc limit 8`,
    params,
  );
}
