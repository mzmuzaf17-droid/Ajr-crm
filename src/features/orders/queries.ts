import 'server-only';
import type { Approval, DeliveryState, FixReason, OrderStep, ReturnReason } from '@/features/delivery/rules';
import type { Tx } from '@/lib/db/driver';
import { IN_PROCESS, ORDER_PARTS, type OrderPart, type PartKey } from './parts';

/** B1.5 (docs/loyiha.md 17): the orders the caller may see, from v_order_list (operator: own, ROP: room, admin: all). */
export interface OrderFilter {
  /** days of placing the order, Tashkent, both included */
  from: string;
  to: string;
  /** who placed the order */
  operator?: string;
  q?: string;
}

export interface OrderRow {
  order_id: string;
  lead_id: string;
  operator_name: string | null;
  owner_name: string | null;
  room_name: string | null;
  full_name: string;
  phone: string;
  address: string | null;
  note: string | null;
  items: string;
  qty: number;
  total: number;
  taken_total: number | null;
  placed_at: Date;
  approval: Approval;
  approved_at: Date | null;
  approved_by_name: string | null;
  approval_reason: FixReason | null;
  approval_note: string | null;
  delivery_state: DeliveryState | null;
  handed_at: Date | null;
  delivery_date: string | null;
  courier_name: string | null;
  delivered_at: Date | null;
  returned_at: Date | null;
  return_reason: ReturnReason | null;
  done_at: Date | null;
  step: OrderStep;
}

/** The numbers over the whole filter (not the page): all, Uspeshka (money taken), Atkaz, still on the way. */
export interface OrderSummary {
  count: number;
  total: number;
  won: number;
  won_sum: number;
  lost: number;
  lost_sum: number;
  process: number;
  process_sum: number;
  parts: Record<PartKey, number>;
}

const steps = (p: OrderPart) => p.steps as readonly OrderStep[] | null;

function where(f: OrderFilter, params: unknown[]) {
  const p = (v: unknown) => {
    params.push(v);
    return `$${params.length}`;
  };
  const w = [
    `placed_at >= (${p(f.from)}::date::timestamp at time zone 'Asia/Tashkent')`,
    `placed_at < ((${p(f.to)}::date + 1)::timestamp at time zone 'Asia/Tashkent')`,
  ];
  if (f.operator) w.push(`created_by = ${p(f.operator)}`);
  if (f.q) {
    const digits = f.q.replace(/\D/g, '');
    if (digits.length >= 4) w.push(`regexp_replace(phone, '\\D', '', 'g') like ${p(`%${digits}%`)}`);
    else w.push(`full_name ilike ${p(`%${f.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`)}`);
  }
  return w.join(' and ');
}

const inSteps = (s: readonly OrderStep[]) => `step in (${s.map((x) => `'${x}'`).join(', ')})`;

export async function orderSummary(tx: Tx, f: OrderFilter): Promise<OrderSummary> {
  const params: unknown[] = [];
  const w = where(f, params);
  const lost = steps(ORDER_PARTS[5])!;
  const parts = ORDER_PARTS.filter((p) => p.steps)
    .map((p) => `count(*) filter (where ${inSteps(steps(p)!)})::int as "${p.key}"`)
    .join(', ');
  const [r] = await tx.q<Omit<OrderSummary, 'parts'> & Record<PartKey, number>>(
    `select count(*)::int as count, coalesce(sum(total), 0)::float8 as total,
       count(*) filter (where step = 'won')::int as won,
       coalesce(sum(coalesce(taken_total, total)) filter (where step = 'won'), 0)::float8 as won_sum,
       count(*) filter (where ${inSteps(lost)})::int as lost,
       coalesce(sum(total) filter (where ${inSteps(lost)}), 0)::float8 as lost_sum,
       count(*) filter (where ${inSteps(IN_PROCESS)})::int as process,
       coalesce(sum(total) filter (where ${inSteps(IN_PROCESS)}), 0)::float8 as process_sum,
       ${parts}
     from public.v_order_list where ${w}`,
    params,
  );
  const x = r!;
  return {
    count: x.count,
    total: x.total,
    won: x.won,
    won_sum: x.won_sum,
    lost: x.lost,
    lost_sum: x.lost_sum,
    process: x.process,
    process_sum: x.process_sum,
    parts: Object.fromEntries(ORDER_PARTS.map((p) => [p.key, p.steps ? x[p.key] : x.count])) as Record<PartKey, number>,
  };
}

/** One page of a tab, the newest order first. */
export async function listOrders(tx: Tx, f: OrderFilter, part: OrderPart, page: number, size = 50) {
  const params: unknown[] = [];
  let w = where(f, params);
  const s = steps(part);
  if (s) w += ` and ${inSteps(s)}`;
  return tx.q<OrderRow>(
    `select order_id, lead_id, operator_name, owner_name, room_name, full_name, phone, address, note, items, qty,
       total::float8 as total, taken_total::float8 as taken_total, placed_at, approval, approved_at, approved_by_name,
       approval_reason, approval_note, delivery_state, handed_at, delivery_date::text, courier_name, delivered_at,
       returned_at, return_reason, done_at, step
     from public.v_order_list where ${w}
     order by placed_at desc, order_id limit ${size} offset ${(page - 1) * size}`,
    params,
  );
}

/** Who placed orders the caller may see: the operator filter of the ROP and the admin. */
export async function orderOperators(tx: Tx) {
  return tx.q<{ id: string; full_name: string }>(
    `select distinct created_by as id, operator_name as full_name from public.v_order_list
      where created_by is not null and operator_name is not null order by 2`,
  );
}
