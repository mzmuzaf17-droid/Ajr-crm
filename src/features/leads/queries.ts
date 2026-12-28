import 'server-only';
import type { Tx } from '@/lib/db';
import type { Lane, LostReason, Role, SourceKind, Stage, TaskKind } from '@/lib/labels';
import { LANES } from '@/lib/labels';
import type { Approval, DeliveryState, FixReason, ReturnReason } from '@/features/delivery/rules';
import type { CourseResult, CourseStep } from '@/features/tasks/course';
import type { Caution } from './card/caution-rows';
import { usualFormat, type PriceFormat, type PriceTable } from './prices';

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
  district: string | null;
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
  /** B1.4: where the order is; null when the lead has none */
  order_approval: Approval | null;
  order_delivery: DeliveryState | null;
  order_return_reason: ReturnReason | null;
  /** B1.5: when the logistics marked Uspeshka or Atkaz */
  order_done_at: Date | null;
  /** B1.5: the lane of the board, from v_leads (an Uspeshka or Atkaz moves there one day after the mark) */
  lane: Lane;
  lost_reason: LostReason | null;
  lost_note: string | null;
}

export interface LeadFilter {
  pipeline?: Pipeline;
  queue?: LeadQueue;
  q?: string;
  /** a lane of the board: a stage, or "won" for the orders marked Uspeshka */
  stage?: Lane;
  source?: string;
  product?: string;
  from?: string;
  to?: string;
  /** owner id, or 'none' for unassigned (ROP / admin) */
  owner?: string;
  /** lost reason of closed leads ("Sabablar") */
  reason?: LostReason;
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

/** Board filter, view and page: carried from the board to a lead card and back, so the working list is kept. */
const LIST_KEYS = ['q', 'etap', 'manba', 'mahsulot', 'masul', 'sabab', 'dan', 'gacha', 'view', 'sahifa', 'navbat'];
export function listParams(sp: Record<string, string | string[] | undefined>): URLSearchParams {
  const p = new URLSearchParams();
  for (const k of LIST_KEYS) if (typeof sp[k] === 'string') p.set(k, sp[k]);
  return p;
}

export function parseFilter(sp: Record<string, string | string[] | undefined>): LeadFilter {
  const s = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string).trim() : '');
  const f: LeadFilter = {};
  const queue = s('navbat');
  if (Object.hasOwn(QUEUE_LABELS, queue)) f.queue = queue as LeadQueue;
  if (s('q')) f.q = s('q').slice(0, 60);
  if ((LANES as string[]).includes(s('etap'))) f.stage = s('etap') as Lane;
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
  if (f.pipeline) w.push(`pipeline = ${p(f.pipeline)}`);
  if (f.queue) w.push('is_open', QUEUE_RULE[f.queue]);
  if (f.q) {
    const digits = f.q.replace(/\D/g, '');
    if (digits.length >= 9) w.push(`id in (select public.find_leads_by_phone(${p(f.q)}))`);
    else if (digits.length === 4 && digits === f.q.replace(/\s/g, '')) w.push(`phone_last4 = ${p(digits)}`);
    else w.push(`full_name ilike ${p(`%${f.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)}`);
  }
  // A lane, as on the board (B1.5): "Zakaz" keeps a marked order one day, then it is in "Uspeshka" or "Atkaz".
  if (f.stage) w.push(`lane = ${p(f.stage)}`);
  if (f.source) w.push(`source_id = ${p(f.source)}`);
  if (f.product) w.push(`product_id = ${p(f.product)}`);
  if (f.owner === 'none') w.push('owner_id is null');
  else if (f.owner) w.push(`owner_id = ${p(f.owner)}`);
  if (f.reason) w.push(`lost_reason = ${p(f.reason)}`);
  if (f.from) w.push(`created_at >= (${p(f.from)}::date::timestamp at time zone 'Asia/Tashkent')`);
  if (f.to) w.push(`created_at < ((${p(f.to)}::date + 1)::timestamp at time zone 'Asia/Tashkent')`);
  return w.length ? `where ${w.join(' and ')}` : '';
}

export const LEAD_COLS = `id, pipeline, stage_version, stage, attempts, full_name, phone_masked, phone_e164, owner_name, region, district, address, product_id, product_name, source_name, source_kind,
  note, is_repeat, is_open, created_at, stage_changed_at, next_due, next_task_kind, order_total, lost_reason, lost_note,
  order_approval, order_delivery, order_return_reason, order_done_at, lane`;

/** The lane of the board: worked out in v_leads (B1.5). */
const LANE = 'lane';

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

/** Kanban: per lane, count over the whole filter + the first cards (closed stages included, no time limit). */
export async function kanbanLeads(tx: Tx, f: LeadFilter, perColumn = 60) {
  const params: unknown[] = [];
  const w = where(f, params);
  const scope = w;
  // One pass over the view: each lane's count comes with its rows (a lane with leads always sends at least one row).
  const rows = await tx.q<LeadRow & { last_note: string | null; lane_n: number }>(
    `select x.*, coalesce(n.note, x.note) as last_note from (
       select ${LEAD_COLS}, row_number() over (partition by ${LANE} order by
         case when is_open then coalesce(next_due, created_at) end asc nulls last, stage_changed_at desc) as rn,
         (count(*) over (partition by ${LANE}))::int as lane_n
       from public.v_leads ${scope}
     ) x
     left join lateral (
       select e.note from public.v_lead_events e
       where e.lead_id = x.id and e.kind = 'note' and e.note is not null
       order by e.created_at desc, e.id desc limit 1
     ) n on true
     where x.rn <= ${perColumn}`,
    params,
  );
  const byLane = Object.fromEntries(
    LANES.map((s) => [s, { count: 0, rows: [] as (LeadRow & { last_note: string | null })[] }]),
  ) as Record<Lane, { count: number; rows: (LeadRow & { last_note: string | null })[] }>;
  for (const { lane_n, ...r } of rows) {
    byLane[r.lane].count = lane_n;
    byLane[r.lane].rows.push(r);
  }
  return byLane;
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
  /** the note this one answers (U31) */
  reply_to: number | null;
}

export interface CardLead extends LeadRow {
  customer_id: string;
  owner_id: string | null;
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
  /** answers typed on the illness pages: "bosim:0" → "150/95" */
  answers: Record<string, string>;
  /** marked on the illness pages (U37): "bosim" → its symptoms and stage */
  illnesses: Record<string, { symptoms: string[]; stage: string | null }>;
}

/** The confirmed order on the card, with its delivery step (B1). */
export interface CardOrder {
  id: string;
  total: number;
  address: string | null;
  delivery_date: string | null;
  note: string | null;
  /** B1.4: the ROP's answer */
  approval: Approval;
  approval_reason: FixReason | null;
  approval_note: string | null;
  approved_at: Date | null;
  approved_by_name: string | null;
  taken_total: number | null;
  delivered_at: Date | null;
  delivery_state: DeliveryState | null;
  delivery_version: number;
  /** B2.3: the price table it was written by, and what the table said then */
  price_format: PriceFormat | null;
  table_total: number | null;
  /** a client of the Baza who has not bought here before */
  first_order: boolean | null;
  courier_id: string | null;
  courier_name: string | null;
  courier_phone: string | null;
  return_reason: ReturnReason | null;
  /** B2.1: delivery day + the longest line (qty × product days) */
  course_end: string | null;
  /** B2.4: what the customer said in "Natija qo‘ng‘irog‘i" */
  result: CourseResult | null;
  result_note: string | null;
}

/** One order of the customer ("Zakazlar" on the card). */
export interface CustomerOrder {
  id: string;
  lead_id: string;
  at: Date;
  total: number;
  address: string | null;
  delivery_date: string | null;
  approval: Approval;
  approval_reason: FixReason | null;
  delivery_state: DeliveryState | null;
  return_reason: ReturnReason | null;
  courier_name: string | null;
  items: { name: string; qty: number }[];
}

/** An open task of the lead (the strip above the note box). */
export interface OpenTask {
  id: string;
  kind: TaskKind;
  title: string | null;
  due_at: Date;
  created_by: string | null;
  created_by_name: string | null;
  assignee_id: string | null;
  assignee_name: string | null;
  /** B2.4, B2.5: a call planned by the delivery of an order */
  course: CourseStep | null;
}

/** Another number of the customer: a relative who picks up the phone. */
export interface CardContact {
  id: string;
  name: string;
  phone: string;
}

/** Short summary of a recorded call: [title, text, second it starts at]. */
export interface CallSummary {
  rows: [string, string, number?][];
}

/**
 * Who opens the card: the owner's side (own = may change it) or a colleague mentioned in its talk, who may read it
 * and answer there. Makes the invited card readable for this one transaction (migration 20261224000100).
 */
export async function openLead(tx: Tx, id: string): Promise<{ own: boolean; invited: boolean }> {
  if (!UUID.test(id)) return { own: false, invited: false };
  const [r] = await tx.q<{ own: boolean; invited: boolean }>(
    `select set_config('app.open_lead', $1, true), public.can_see_lead($1::uuid) as own, public.invited_to_lead($1::uuid) as invited`,
    [id],
  );
  return { own: !!r?.own, invited: !!r?.invited };
}

/** Everything the full-page client card (design B2) shows. */
export async function leadCard(tx: Tx, id: string) {
  if (!UUID.test(id)) return null;
  type Order = CardOrder;
  type CardDetails = CardLead & {
    events: EventRow[];
    profile: Profile | null;
    items: { product_id: string; name: string; qty: number; price: number | null; taken: number | null }[];
    order: Order | null;
    /** U31: all orders of this customer the reader may see, newest first (up to 50) */
    orders: CustomerOrder[];
    /** B2.2: delivered (paid) orders of this customer, all time; null before the first one */
    value: { deliveries: number; ltv: number } | null;
    /** open tasks, soonest first */
    tasks: OpenTask[];
    contacts: CardContact[];
    summaries: Record<string, CallSummary>;
  };
  // One request to the database on the authenticated transaction instead of
  // a lead lookup followed by six round trips for its related rows.
  const [row] = await tx.q<CardDetails>(
    `with card as (select ${LEAD_COLS}, customer_id, owner_id, assigned_at, first_call_at, order_id
                    from public.v_leads where id = $1)
     select c.*,
       (select coalesce(jsonb_agg(to_jsonb(e) order by e.created_at, e.id), '[]'::jsonb) from
         (select id, kind, from_stage, to_stage, note, data, created_at, actor_id, actor_name, actor_role, pinned_at, reply_to
          from public.v_lead_events where lead_id = c.id order by created_at desc, id desc limit 300) e) as events,
       (select to_jsonb(p) from
         (select for_whom, age, gender, problem, since, previous_product, chronic, pregnancy, allergy, answers, illnesses
          from public.customer_profile where customer_id = c.customer_id) p) as profile,
       (select coalesce(jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', i.qty,
                 'price', i.price, 'taken', i.taken_qty) order by p.sort, p.id), '[]'::jsonb)
          from public.order_items i join public.products p on p.id = i.product_id
          where i.order_id = c.order_id) as items,
       (select to_jsonb(o) from
         (select o.id, o.total, o.address, o.delivery_date::text, o.note, o.delivery_state, o.delivery_version,
                 o.courier_id, k.full_name as courier_name, k.phone as courier_phone, o.return_reason,
                 o.course_end::text, o.approval, o.approval_reason, o.approval_note, o.approved_at,
                 public.staff_name(o.approved_by) as approved_by_name, o.taken_total, o.delivered_at, o.price_format, o.table_total,
                 public.first_baza_order(o.id) as first_order, r.result, r.note as result_note
          from public.orders o left join public.couriers k on k.id = o.courier_id
          left join public.v_course_results r on r.order_id = o.id where o.id = c.order_id) o) as "order",
       (select coalesce(jsonb_agg(to_jsonb(r) order by r.at desc, r.id), '[]'::jsonb) from
         (select o.id, l.id as lead_id, o.confirmed_at as at, o.total, o.address, o.delivery_date::text, o.delivery_state,
                 o.approval, o.approval_reason, o.return_reason, k.full_name as courier_name,
                 (select coalesce(jsonb_agg(jsonb_build_object('name', p.name, 'qty', i.qty) order by p.sort, p.name), '[]'::jsonb)
                    from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id) as items
          from public.v_leads l join public.orders o on o.id = l.order_id left join public.couriers k on k.id = o.courier_id
          where l.customer_id = c.customer_id order by o.confirmed_at desc, o.id limit 50) r) as orders,
       (select jsonb_build_object('deliveries', v.deliveries, 'ltv', v.ltv)
          from public.v_customer_value v where v.customer_id = c.customer_id) as value,
       (select coalesce(jsonb_agg(to_jsonb(t) order by t.due_at, t.id), '[]'::jsonb)
          from (select id, kind, title, due_at, created_by, public.staff_name(created_by) as created_by_name,
                       assignee_id, public.staff_name(assignee_id) as assignee_name,
                       (select v.step from public.v_course_tasks v where v.task_id = tasks.id) as course from public.tasks
                 where lead_id = c.id and done_at is null and canceled_at is null order by due_at, id limit 30) t) as tasks,
       (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'phone', k.phone_e164) order by k.created_at, k.id), '[]'::jsonb)
          from public.customer_contacts k where k.customer_id = c.customer_id) as contacts,
       (select coalesce(jsonb_object_agg(k.call_id, k.summary), '{}'::jsonb)
          from public.calls k where k.lead_id = c.id and k.summary is not null) as summaries
      from card c`,
    [id],
  );
  if (!row) return null;
  const { events, profile, items, order, orders, value, tasks, contacts, summaries, ...lead } = row;
  // JSON timestamps are strings; match the driver's normal timestamp decoding.
  for (const event of events) {
    event.created_at = new Date(event.created_at);
    if (event.pinned_at) event.pinned_at = new Date(event.pinned_at);
  }
  for (const task of tasks) task.due_at = new Date(task.due_at);
  for (const o of orders) o.at = new Date(o.at);
  if (order?.approved_at) order.approved_at = new Date(order.approved_at);
  if (order?.delivered_at) order.delivered_at = new Date(order.delivered_at);
  return { lead, events, profile, items, order, orders, value, tasks, contacts, summaries };
}

/** What the order window starts with, the same from the card, the board and "Vazifalar". */
export interface OrderStart {
  name: string;
  product_id: string | null;
  /** ready address: region, district, street; empty while the street is not known */
  address: string;
  /** where the last order went, or the region and district */
  before: string | null;
  /** questions not asked yet, in small letters */
  ask: string[];
  cautions: Caution[];
  /** orders the client sent back, from the third one on (B4.3): take the money first */
  returns: number | null;
  /** B2.3: the three price tables and the one this client starts with */
  prices: PriceTable;
  format: PriceFormat;
}

export function orderStartOf(
  lead: Pick<CardLead, 'full_name' | 'product_id' | 'region' | 'district' | 'address' | 'pipeline'>,
  profile: Pick<Profile, 'allergy' | 'chronic' | 'pregnancy' | 'gender'> | null,
  last: string | null,
  cautions: Caution[],
  returns: number | null,
  prices: PriceTable,
): OrderStart {
  const home = [lead.region, lead.district].filter(Boolean).join(', ');
  const empty = (v?: string | null) => !v?.trim();
  return {
    name: lead.full_name,
    product_id: lead.product_id,
    address: !lead.address ? '' : lead.district ? `${home}, ${lead.address}` : lead.address,
    before: last || home || null,
    ask: [
      empty(profile?.allergy) && 'allergiya',
      empty(profile?.chronic) && 'surunkali kasallik',
      empty(profile?.pregnancy) && profile?.gender !== 'erkak' && 'homiladorlik, emizish',
    ].filter((x): x is string => !!x),
    cautions,
    returns,
    prices,
    format: usualFormat(lead.pipeline),
  };
}

/** B4.3: how many orders the client sent back; null while there is no reason to ask for money first. */
export const prepayAdvice = async (tx: Tx, id: string) =>
  (await tx.q<{ n: number | null }>('select public.prepay_advice($1) as n', [id]))[0]!.n;

/** B2.3: Sozlamalar → Narxlar. */
export const priceTable = async (tx: Tx) =>
  (await tx.q<{ v: PriceTable }>(`select value as v from public.settings where key = 'prices'`))[0]!.v;

export const leadCautions = (tx: Tx, id: string) =>
  // B3.1: questionnaire answers against the product caution rules.
  tx.q<Caution>('select product_id, kind, status, answer, rule from public.lead_cautions($1)', [id]);

export async function orderStart(tx: Tx, id: string): Promise<OrderStart | null> {
  const [row] = await tx.q<{
    full_name: string;
    product_id: string | null;
    region: string | null;
    district: string | null;
    address: string | null;
    pipeline: Pipeline;
    profile: Profile | null;
    last: string | null;
  }>(
    `select l.full_name, l.product_id, l.region, l.district, l.address, l.pipeline,
       (select to_jsonb(p) from (select allergy, chronic, pregnancy, gender
          from public.customer_profile where customer_id = l.customer_id) p) as profile,
       (select o.address from public.v_leads k join public.orders o on o.id = k.order_id
          where k.customer_id = l.customer_id and o.address is not null order by o.confirmed_at desc, o.id limit 1) as last
     from public.v_leads l where l.id = $1`,
    [id],
  );
  return row
    ? orderStartOf(
        row,
        row.profile,
        row.last,
        await leadCautions(tx, id),
        await prepayAdvice(tx, id),
        await priceTable(tx),
      )
    : null;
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

/** A talk script by ailment ("Kasallik skriptlari" on the card, "Sozlamalar" for the admin). */
export interface SalesScript {
  id: string;
  title: string;
  greeting: string;
  questions: string[];
  explain: string;
  objection: string;
  is_sample: boolean;
}

export const salesScripts = (tx: Tx) =>
  tx.q<SalesScript>(
    'select id, title, greeting, questions, explain, objection, is_sample from public.sales_scripts order by sort, title',
  );

/** One client in the "Chat" list: the last message written for me there. */
export interface ChatThread {
  lead: string;
  customer: string;
  event: number;
  at: string;
  who: string;
  role: Role | null;
  text: string;
  tags: { id: string; tag: string }[];
  unread: boolean;
  /** what I answered after it */
  mine: string | null;
}

export async function myChat(tx: Tx): Promise<ChatThread[]> {
  const rows = await tx.q<{
    lead_id: string;
    customer: string;
    event_id: number;
    at: Date;
    actor_name: string | null;
    actor_role: Role | null;
    note: string | null;
    data: { mentions?: { id: string; tag: string }[] } | null;
    unread: boolean;
    my_reply: string | null;
  }>('select * from public.my_chat(30)');
  return rows.map((r) => ({
    lead: r.lead_id,
    customer: r.customer,
    event: Number(r.event_id),
    at: new Date(r.at).toISOString(),
    who: (r.actor_name ?? 'Tizim').trim().split(/\s+/)[0]!,
    role: r.actor_role,
    text: r.note ?? '',
    tags: r.data?.mentions ?? [],
    unread: r.unread,
    mine: r.my_reply,
  }));
}
