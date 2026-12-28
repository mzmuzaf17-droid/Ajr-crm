import {
  FIX_REASON_LABEL,
  RETURN_REASON_LABEL,
  type Approval,
  type DeliveryState,
  type FixReason,
  type ReturnReason,
} from '@/features/delivery/rules';

/** What one line of an order's way needs (a row of v_order_list). */
export interface PathInput {
  placed_at: Date | string;
  operator_name: string | null;
  approval: Approval;
  approved_at: Date | string | null;
  approved_by_name: string | null;
  approval_reason: FixReason | null;
  approval_note: string | null;
  delivery_state: DeliveryState | null;
  handed_at: Date | string | null;
  delivery_date: string | null;
  courier_name: string | null;
  delivered_at: Date | string | null;
  returned_at: Date | string | null;
  return_reason: ReturnReason | null;
  qty: number;
  total: number;
  taken_total: number | null;
}

export interface PathStep {
  /** done: it happened; now: it is waiting there; bad: sent back or Atkaz */
  tone: 'done' | 'now' | 'bad' | 'won';
  label: string;
  at: Date | string | null;
  /** who, or the details, in a few words */
  detail: string | null;
}

/**
 * B1.5: an order's way, step by step, as the "Buyurtmalar" page opens it (docs/loyiha.md 17, B1.4): placed →
 * the ROP's answer → the courier → Uspeshka or Atkaz. Only what happened, and the one step it waits at now.
 */
export function orderPath(o: PathInput): PathStep[] {
  const path: PathStep[] = [{ tone: 'done', label: 'Zakaz urildi', at: o.placed_at, detail: o.operator_name }];
  const canceled: PathStep = { tone: 'bad', label: 'Bekor qilindi', at: null, detail: null };
  // Cancelled before the ROP confirmed it: it waits for nobody any more.
  if (o.delivery_state === 'canceled' && o.approval !== 'ok') return [...path, canceled];
  if (o.approval === 'waiting') {
    path.push({ tone: 'now', label: 'ROP tasdig‘i kutilmoqda', at: null, detail: null });
    return path;
  }
  if (o.approval === 'rejected') {
    const why = o.approval_reason ? FIX_REASON_LABEL[o.approval_reason] : null;
    path.push({
      tone: 'bad',
      label: 'ROP qaytardi',
      at: null,
      detail: [why, o.approval_note].filter(Boolean).join(': ') || null,
    });
    return path;
  }
  path.push({ tone: 'done', label: 'ROP tasdiqladi', at: o.approved_at, detail: o.approved_by_name });
  if (o.delivery_state === 'canceled' && !o.handed_at) return [...path, canceled];
  if (!o.handed_at) {
    path.push({ tone: 'now', label: 'Logistikada: kuryerga berilishi kutilmoqda', at: null, detail: null });
    return path;
  }
  path.push({
    tone: o.delivery_state === 'with_courier' ? 'now' : 'done',
    label: 'Kuryerga berildi',
    at: o.handed_at,
    detail:
      [o.courier_name, o.delivery_date && `yetkazish ${o.delivery_date.split('-').reverse().join('.')}`]
        .filter(Boolean)
        .join(', ') || null,
  });
  if (o.delivery_state === 'delivered') {
    const part = o.taken_total != null && o.taken_total < o.total;
    path.push({
      tone: 'won',
      label: 'Uspeshka',
      at: o.delivered_at,
      detail: part ? 'bir qismini oldi' : `${o.qty} dona, pul to‘liq olindi`,
    });
  } else if (o.delivery_state === 'returned' || o.delivery_state === 'canceled') {
    path.push({
      tone: 'bad',
      label: 'Atkaz',
      at: o.returned_at,
      detail: o.return_reason ? RETURN_REASON_LABEL[o.return_reason] : null,
    });
    if (o.delivery_state === 'canceled') path.push(canceled);
  }
  return path;
}
