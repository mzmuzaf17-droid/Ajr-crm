import { CircleAlert, Clock } from 'lucide-react';
import { cx } from '@/components/ui';
import type { DueTone } from '@/lib/format';

export type DueKind = Exclude<DueTone, 'none'>;

/** Due colours, the same on the board, the list and the card: overdue red, today orange, later grey. */
export const DUE_CHIP: Record<DueKind, string> = {
  overdue: 'bg-danger/15 text-danger',
  today: 'bg-warning/15 text-warning',
  later: 'bg-muted text-subtle',
};
/** A later call needs no icon: "ertaga" or "26-dek" says it, and the room goes to the operator's name. */
const ICON = { overdue: CircleAlert, today: Clock, later: null };

/** When to call next. Late and today have their own icons, so telling them apart does not need the colour. */
export function DueChip({ tone, label, title }: { tone: DueKind; label: string; title?: string }) {
  const Icon = ICON[tone];
  return (
    <span
      data-due={tone}
      title={title}
      className={cx(
        'relative inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap tabular-nums',
        DUE_CHIP[tone],
      )}
    >
      {Icon && <Icon className="size-3 shrink-0" aria-hidden />}
      {tone === 'overdue' && <span className="sr-only">Kechikkan: </span>}
      {label}
    </span>
  );
}

/** An open lead with nothing planned: it would be forgotten, so it asks for attention. */
export function NoTaskChip() {
  return (
    <span
      data-no-task
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-dashed border-warning/60 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-warning"
    >
      <CircleAlert className="size-3 shrink-0" aria-hidden />
      Vazifasiz
    </span>
  );
}
