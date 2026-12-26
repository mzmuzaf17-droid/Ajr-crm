import { orderStatus, type Approval, type DeliveryState, type ReturnReason } from '@/features/delivery/rules';
import { dayTime, dueTone, money, when, type DueTone } from '@/lib/format';
import { OPEN_STAGES, REASON_LABEL, STAGE_LABEL, type Lane, type LostReason, type Stage } from '@/lib/labels';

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
  /** B1.5: when the logistics marked Uspeshka or Atkaz, and the lane the card stands in */
  order_done_at?: string | null;
  lane?: Lane;
  lost_reason: LostReason | null;
  stage_changed_at: string;
}

const DAY = 24 * 60 * 60 * 1000;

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
    // B1.5: a marked order waits one day in "Zakaz", then moves to "Uspeshka" or "Atkaz" by itself.
    const moved = c.lane === 'won' || c.lane === 'refused';
    const done = c.order_done_at && (state === 'delivered' || state === 'returned') ? new Date(c.order_done_at) : null;
    const moves = done && !moved ? new Date(done.getTime() + DAY) : null;
    return {
      kind: 'closed',
      late: c.order_approval === 'rejected' || state === 'returned',
      // The lane "Uspeshka" or "Atkaz" says it already; the day is of more use there.
      label: moved && done ? dayTime(done) : words,
      title:
        `${words}. Zakaz: ${when(c.stage_changed_at, now)}` +
        (moves ? `. ${state === 'delivered' ? 'Uspeshka' : 'Atkaz'} ustuniga o‘tadi: ${when(moves, now)}` : ''),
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
