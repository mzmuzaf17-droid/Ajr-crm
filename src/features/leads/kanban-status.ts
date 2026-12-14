import { dueTone, money, shortWhen, when, type DueTone } from '@/lib/format';
import { OPEN_STAGES, REASON_LABEL, type LostReason, type Stage } from '@/lib/labels';

/** What the bottom row of a Kanban card says about the lead. */
export type CardStatus =
  | { kind: 'due'; tone: Exclude<DueTone, 'none'>; label: string; title: string }
  | { kind: 'money'; label: string }
  | { kind: 'reason'; label: string }
  | { kind: 'none'; label: string | null };

export interface StatusInput {
  stage: Stage;
  next_due: string | null;
  order_total: number | null;
  lost_reason: LostReason | null;
  reason_name?: string | null;
}

/**
 * Open lead: the next call time (red once it has passed, amber later today, grey after).
 * Closed lead: the order sum or the reason; never a due chip, even if a personal task is still open on it.
 */
export function cardStatus(c: StatusInput, now: Date): CardStatus {
  if (c.order_total) return { kind: 'money', label: money(c.order_total) };
  if (!OPEN_STAGES.includes(c.stage))
    return c.lost_reason
      ? { kind: 'reason', label: c.reason_name ?? REASON_LABEL[c.lost_reason] }
      : { kind: 'none', label: null };
  if (!c.next_due) return { kind: 'none', label: 'Vazifasiz' };
  const tone = dueTone(c.next_due, now) as Exclude<DueTone, 'none'>;
  return {
    kind: 'due',
    tone,
    label: shortWhen(c.next_due, now),
    title: `${tone === 'overdue' ? 'Muddati o‘tgan' : 'Keyingi qo‘ng‘iroq'}: ${when(c.next_due, now)}`,
  };
}
