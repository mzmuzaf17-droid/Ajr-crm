import { orderStatus, type Approval, type DeliveryState, type ReturnReason } from '@/features/delivery/rules';
import { dayTime, dueTone, money, when, type DueTone } from '@/lib/format';
import { OPEN_STAGES, REASON_LABEL, STAGE_LABEL, type LostReason, type Stage } from '@/lib/labels';

/** The bottom row of a Kanban card and, for a closed lead, the line in place of the last note. */
export type CardStatus = {
  label: string;
  title: string;
  /** the red mark: the call has been missed */
  late: boolean;
  /** closed lead: the order sum or the reason */
  line: string | null;
} & ({ kind: 'due'; tone: Exclude<DueTone, 'none'> } | { kind: 'closed' } | { kind: 'none' });

export interface StatusInput {
  stage: Stage;
  next_due: string | null;
  order_total: number | null;
  /** B1.4: where the order is */
  order_approval?: Approval | null;
  order_delivery?: DeliveryState | null;
  order_return_reason?: ReturnReason | null;
  lost_reason: LostReason | null;
  stage_changed_at: string;
}

/**
 * Open lead: the next call time, always the day and the hour; late once it has passed. A new lead is due the moment
 * it comes, so its time is never marked late (docs/loyiha.md, U33).
 * Order: where it is on its way (docs/loyiha.md 17, B1.4).
 * Closed lead: when it was closed; never a due time, even if a personal task is still open on it.
 */
export function cardStatus(c: StatusInput, now: Date): CardStatus {
  if (c.stage === 'confirmed' && c.order_approval) {
    const state = c.order_delivery ?? null;
    const words = orderStatus({ approval: c.order_approval, state, reason: c.order_return_reason });
    return {
      kind: 'closed',
      late: c.order_approval === 'rejected' || state === 'returned',
      // The lane "Uspeshka" says it already; the day is of more use there.
      label: state === 'delivered' ? dayTime(c.stage_changed_at) : words,
      title: `${words}. Zakaz: ${when(c.stage_changed_at, now)}`,
      line: c.order_total ? money(c.order_total) : null,
    };
  }
  if (c.order_total || !OPEN_STAGES.includes(c.stage))
    return {
      kind: 'closed',
      late: false,
      label: dayTime(c.stage_changed_at),
      title: `${STAGE_LABEL[c.stage]}: ${when(c.stage_changed_at, now)}`,
      line: c.order_total ? money(c.order_total) : c.lost_reason ? REASON_LABEL[c.lost_reason] : null,
    };
  if (!c.next_due)
    return { kind: 'none', late: false, label: 'Vazifasiz', title: 'Keyingi qo‘ng‘iroq belgilanmagan', line: null };
  const tone = dueTone(c.next_due, now) as Exclude<DueTone, 'none'>;
  return {
    kind: 'due',
    tone,
    late: tone === 'overdue' && c.stage !== 'new',
    label: dayTime(c.next_due),
    title: `${tone === 'overdue' ? 'Muddati o‘tgan' : 'Keyingi qo‘ng‘iroq'}: ${when(c.next_due, now)}`,
    line: null,
  };
}
