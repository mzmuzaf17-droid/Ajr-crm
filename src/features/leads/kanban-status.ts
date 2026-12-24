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
  lost_reason: LostReason | null;
  stage_changed_at: string;
}

/**
 * Open lead: the next call time, always the day and the hour; late once it has passed. A new lead is due the moment
 * it comes, so its time is never marked late (docs/loyiha.md, U33).
 * Closed lead: when it was closed; never a due time, even if a personal task is still open on it.
 */
export function cardStatus(c: StatusInput, now: Date): CardStatus {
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
