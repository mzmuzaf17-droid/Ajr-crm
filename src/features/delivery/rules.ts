import type { Role } from '@/lib/labels';

/** B1.4 "Zakaz yo'li" (docs/loyiha.md 17): ROP → logistics → Uspeshka or Atkaz. The rules live in Postgres
 *  (review_order, update_order, set_order_delivery); this file only decides what the screen shows. */
export const DELIVERY_STATES = ['with_courier', 'delivered', 'returned', 'canceled'] as const;
export type DeliveryState = (typeof DELIVERY_STATES)[number];
export type Approval = 'waiting' | 'rejected' | 'ok';

export const DELIVERY_LABEL: Record<DeliveryState, string> = {
  with_courier: 'Kuryerga berildi',
  delivered: 'Uspeshka',
  returned: 'Atkaz',
  canceled: 'Bekor',
};

export const RETURN_REASONS = ['refused', 'not_home', 'phone_off', 'wrong_address', 'changed_mind', 'other'] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  refused: 'Rad etdi',
  not_home: 'Uyda yo‘q',
  phone_off: 'Telefon o‘chiq',
  wrong_address: 'Manzil noto‘g‘ri',
  changed_mind: 'Fikridan qaytdi',
  other: 'Boshqa',
};

/** What the ROP asks to correct. */
export const FIX_REASONS = ['address', 'total', 'product', 'phone'] as const;
export type FixReason = (typeof FIX_REASONS)[number];
export const FIX_REASON_LABEL: Record<FixReason, string> = {
  address: 'Manzil',
  total: 'Summa',
  product: 'Mahsulot',
  phone: 'Telefon',
};

/** Where the order is now, the same as v_order_desk.step (its "done" is told apart: won or lost). */
export type OrderStep = 'waiting' | 'rejected' | 'give' | 'way' | 'won' | 'lost' | 'canceled';

export function orderStep(approval: Approval, state: DeliveryState | null): OrderStep {
  if (state === 'with_courier') return 'way';
  if (state === 'delivered') return 'won';
  if (state === 'returned') return 'lost';
  if (state === 'canceled') return 'canceled';
  return approval === 'ok' ? 'give' : approval;
}

/** The state of an order in a few words: "Atkaz: Uyda yo‘q". */
export function orderStatus(o: {
  approval: Approval;
  state: DeliveryState | null;
  fix?: FixReason | null;
  reason?: ReturnReason | null;
  courier?: string | null;
}): string {
  switch (orderStep(o.approval, o.state)) {
    case 'waiting':
      return 'ROP tasdig‘i kutilmoqda';
    case 'rejected':
      return o.fix ? `ROP qaytardi: ${FIX_REASON_LABEL[o.fix].toLowerCase()}` : 'ROP qaytardi';
    case 'give':
      return 'Logistikada';
    case 'way':
      return o.courier ? `Kuryerda, ${o.courier}` : 'Kuryerda';
    case 'won':
      return 'Uspeshka';
    case 'lost':
      return o.reason ? `Atkaz: ${RETURN_REASON_LABEL[o.reason].toLowerCase()}` : 'Atkaz';
    case 'canceled':
      return 'Bekor qilingan';
  }
}

/** Badge colours of the state. */
export const STEP_TONE: Record<OrderStep, string> = {
  waiting: 'bg-primary-soft text-primary-strong',
  rejected: 'bg-danger-soft text-danger-strong',
  give: 'bg-primary-soft text-primary-strong',
  way: 'bg-primary-soft text-primary-strong',
  won: 'bg-success-soft text-success-strong',
  lost: 'bg-danger-soft text-danger-strong',
  canceled: 'bg-muted text-subtle',
};

export type OrderAction = 'approve' | 'reject' | 'fix' | 'give' | 'won' | 'lost' | 'take_back' | 'undo' | 'cancel';

/**
 * Buttons for the person whose turn it is. `next` moves the order on; `more` are the rare ones (Zakazlar on the card).
 * The admin may do everything the ROP and the logistics do.
 */
export function orderActions(step: OrderStep, role: Role): { next: OrderAction[]; more: OrderAction[] } {
  const admin = role === 'admin';
  const rop = admin || role === 'rop';
  const logistics = admin || role === 'logistics';
  const card = role !== 'logistics';
  const only = (...a: (OrderAction | false)[]) => a.filter((x): x is OrderAction => !!x);
  switch (step) {
    case 'waiting':
      return { next: only(rop && 'reject', rop && 'approve'), more: only(card && 'fix', rop && 'cancel') };
    case 'rejected':
      return { next: only(card && 'fix'), more: only(rop && 'cancel') };
    case 'give':
      return { next: only(logistics && 'give'), more: only(rop && 'take_back', rop && 'cancel') };
    case 'way':
      return { next: only(logistics && 'lost', logistics && 'won'), more: [] };
    case 'lost':
      return { next: only(card && 'fix', logistics && 'give'), more: only(rop && 'cancel') };
    case 'won':
      return { next: [], more: only(admin && 'undo') };
    case 'canceled':
      return { next: [], more: [] };
  }
}

export interface PathOrder {
  id: string;
  version: number;
  approval: Approval;
  state: DeliveryState | null;
  /** what the ROP asked to correct, and in their words */
  fix: FixReason | null;
  fix_note: string | null;
  total: number;
  taken_total: number | null;
  courier_id: string | null;
  courier_name: string | null;
  delivery_date: string | null;
  reason: ReturnReason | null;
  items: { product_id: string; name: string; qty: number; taken: number | null }[];
}

export interface PathStep {
  name: string;
  detail: string;
  look: 'done' | 'now' | 'next' | 'won' | 'bad';
}

/** The three steps of "Zakaz yo‘li" on the card. `texts`: money and dates already written for the screen. */
export function pathSteps(
  o: Pick<PathOrder, 'approval' | 'state' | 'fix' | 'reason' | 'courier_name'>,
  role: Role,
  texts: { approved: string; day: string; money: string },
): PathStep[] {
  const step = orderStep(o.approval, o.state);
  if (step === 'canceled') return [];
  const rop = role === 'rop' || role === 'admin';
  const logistics = role === 'admin' || role === 'logistics';
  const first: PathStep =
    step === 'rejected'
      ? { name: 'ROP qaytardi', detail: o.fix ? `Tuzatish: ${FIX_REASON_LABEL[o.fix].toLowerCase()}` : '', look: 'bad' }
      : step === 'waiting'
        ? { name: 'ROP tasdig‘i', detail: rop ? 'Sizni kutmoqda' : 'ROP tasdiqlaydi', look: 'now' }
        : { name: 'ROP tasdiqladi', detail: texts.approved, look: 'done' };
  const second: PathStep =
    step === 'waiting' || step === 'rejected'
      ? { name: 'Kuryerga berish', detail: 'Logistika', look: 'next' }
      : step === 'give'
        ? { name: 'Kuryerga berish', detail: logistics ? 'Sizni kutmoqda' : 'Logistika tanlaydi', look: 'now' }
        : { name: 'Kuryerga berildi', detail: [o.courier_name, texts.day].filter(Boolean).join(', '), look: 'done' };
  const third: PathStep =
    step === 'way'
      ? { name: 'Natija', detail: logistics ? 'Sizni kutmoqda' : 'Logistika belgilaydi', look: 'now' }
      : step === 'won'
        ? { name: 'Uspeshka', detail: `${texts.money} olindi`, look: 'won' }
        : step === 'lost'
          ? { name: 'Atkaz', detail: o.reason ? RETURN_REASON_LABEL[o.reason] : '', look: 'bad' }
          : { name: 'Natija', detail: 'Uspeshka yoki Atkaz', look: 'next' };
  return [first, second, third];
}
