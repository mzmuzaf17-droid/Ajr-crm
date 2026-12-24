'use client';
import { useState, type ReactNode } from 'react';
import { DateField, TimeField } from '@/components/date-time-fields';
import { cx } from '@/components/ui';
import { fromLocal, localDateISO } from '@/lib/format';

/** Shapes shared by the parts of the customer card. Sizes are measured from the approved picture (docs/design/kartochka). */
export const ICON =
  'flex size-8 shrink-0 items-center justify-center rounded-full text-subtle max-[700px]:min-h-11 max-[700px]:min-w-10';
export const GO = 'bg-k-go font-semibold text-action-fg disabled:opacity-60';
/** the small filled button inside a form */
export const GO_SMALL = cx(
  GO,
  'min-h-[34px] shrink-0 rounded-full border border-k-accent px-[13px] text-[14px] whitespace-nowrap max-[700px]:min-h-11',
);
export const QUIET = 'min-h-8 shrink-0 rounded-full px-2 text-[13px] font-semibold whitespace-nowrap text-subtle';
export const INPUT =
  'h-10 w-full rounded-[10px] border border-k-field bg-card px-[13px] text-[14px] text-fg max-[700px]:text-[16px]';
/** a row of the address, staff and mention lists */
export const HR = 'h-px flex-none bg-line';

export function Chip({
  on,
  dot,
  onClick,
  children,
}: {
  on: boolean;
  dot?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        'inline-flex min-h-8 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-medium whitespace-nowrap text-fg max-[700px]:min-h-11',
        on ? 'border-k-accent bg-k-13' : 'border-k-field bg-card',
      )}
    >
      {dot && <span aria-hidden className="size-[7px] rounded-full" style={{ background: dot }} />}
      {children}
    </button>
  );
}

/** "Boshqa vaqt": any day and time. Gives an instant, or null while something is missing. */
export function DayTime({ day: only, onChange }: { day?: boolean; onChange: (iso: string | null) => void }) {
  const [day, setDay] = useState('');
  const [hm, setHm] = useState('10:00');
  const set = (d: string, t: string) => {
    setDay(d);
    setHm(t);
    onChange(d && /^\d{2}:\d{2}$/.test(t) ? fromLocal(d, t).toISOString() : null);
  };
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1.5">
      <DateField
        aria-label="Kun"
        placeholder="Kunni tanlang"
        className="w-44"
        value={day}
        min={localDateISO()}
        onChange={(d) => set(d, hm)}
      />
      {!only && <TimeField aria-label="Soat" className="w-28" value={hm} onChange={(t) => set(day, t)} />}
    </span>
  );
}

export function Alert({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span role="alert" className={cx('text-[13px] text-k-late-fg', className)}>
      {children}
    </span>
  );
}

/** A panel heading with "4 / 6" next to it. */
export function Heading({ children, count }: { children: ReactNode; count?: ReactNode }) {
  return (
    <div className="flex items-baseline gap-2">
      <h2 className="text-[15px] font-semibold">{children}</h2>
      {count !== undefined && <span className="text-[13px] font-semibold text-subtle">{count}</span>}
    </div>
  );
}
