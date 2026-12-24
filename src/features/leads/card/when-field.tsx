'use client';
import { Clock } from 'lucide-react';
import { useRef, useState } from 'react';
import { DateField } from '@/components/date-time-fields';
import { cx } from '@/components/ui';
import { parseTime, timeSlots, WEEKDAYS_LONG, weekday } from '@/lib/calendar';
import { localDateISO, shortWhen } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { quickTimes, type When } from './when';

const HOURS = timeSlots('09:00', '19:00', 30);
const BOX =
  'h-9 rounded-[10px] border border-k-field bg-card text-[14px] font-medium text-fg max-[700px]:h-11 max-[700px]:w-full';

/** One choice of a few, in one grey strip. */
export function Seg({
  list,
  className,
}: {
  list: { key: string; label: string; on: boolean; go: () => void }[];
  className?: string;
}) {
  return (
    <span className={cx('inline-flex gap-0.5 rounded-[10px] bg-k-track p-[3px] max-[700px]:w-full', className)}>
      {list.map((x) => (
        <button
          key={x.key}
          type="button"
          aria-pressed={x.on}
          onClick={x.go}
          className={cx(
            'h-[31px] rounded-lg px-[11px] text-[13.5px] whitespace-nowrap max-[700px]:h-11 max-[700px]:flex-auto max-[700px]:px-1',
            x.on ? 'bg-k-on font-semibold text-k-accent shadow-sm' : 'font-medium text-k-strong hover:bg-k-10',
          )}
        >
          {x.label}
        </button>
      ))}
    </span>
  );
}

const day = (v: string) => {
  // "25-dek, juma": the short month of the board and the day of the week
  const [y, m, d] = v.split('-').map(Number) as [number, number, number];
  return `${shortWhen(new Date(Date.UTC(y, m - 1, d, 7)), new Date(0))}, ${WEEKDAYS_LONG[weekday(v)]!.slice(0, 4)}`;
};

/** When: a ready time, or a day from the small calendar and an hour, typed or taken from the list. */
export function WhenField({
  value,
  onChange,
  none = false,
}: {
  value: When;
  onChange: (v: When) => void;
  /** offers "Kerak emas" */
  none?: boolean;
}) {
  const now = new Date(useNow());
  const time = parseTime(value.time);
  return (
    <>
      <Seg
        list={[
          ...quickTimes(now).map((q) => ({
            key: q.key,
            label: q.label,
            on: !value.none && q.day === value.day && q.time === time,
            go: () => onChange({ day: q.day, time: q.time, none: false }),
          })),
          ...(none
            ? [{ key: 'none', label: 'Kerak emas', on: value.none, go: () => onChange({ ...value, none: true }) }]
            : []),
        ]}
      />
      {!value.none && (
        <span className="flex items-center gap-1.5 max-[700px]:w-full">
          <DateField
            aria-label="Kun"
            value={value.day}
            min={localDateISO(now)}
            format={day}
            onChange={(d) => onChange({ ...value, day: d })}
            buttonClass={cx(BOX, 'px-[11px] [&>svg]:text-k-accent')}
            className="max-[700px]:flex-1"
          />
          <HourField value={value.time} onChange={(t) => onChange({ ...value, time: t })} />
        </span>
      )}
    </>
  );
}

function HourField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const time = parseTime(value);
  return (
    <span
      className="relative max-[700px]:flex-1"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        // The first Esc closes the list, the next one the form.
        if (e.key === 'Escape' && open) {
          e.preventDefault();
          setOpen(false);
        }
      }}
    >
      <label
        className={cx(
          BOX,
          'inline-flex items-center gap-1.5 pr-1 pl-2.5 focus-within:border-k-accent focus-within:shadow-[0_0_0_1px_var(--link)]',
        )}
      >
        <Clock size={15} aria-hidden className="flex-none text-k-accent" />
        <input
          ref={input}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={5}
          aria-label="Soat"
          title="Yozing yoki ro‘yxatdan tanlang"
          placeholder="10:30"
          value={value}
          onFocus={(e) => (e.target.select(), setOpen(true))}
          onClick={() => setOpen(true)}
          onChange={(e) => onChange(e.target.value)}
          className="kc-bare w-[46px] min-w-0 bg-transparent tabular-nums outline-none max-[700px]:flex-1 max-[700px]:text-[16px]"
        />
      </label>
      {open && (
        <span
          role="group"
          aria-label="Tayyor soatlar"
          className="absolute right-0 bottom-[calc(100%+8px)] z-[8] grid w-[236px] grid-cols-4 gap-0.5 rounded-[14px] border border-line bg-k-pop p-2.5 shadow-k-pop"
        >
          {HOURS.map((h) => (
            <button
              key={h}
              type="button"
              tabIndex={-1}
              aria-pressed={h === time}
              // Keep the caret in the field.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => (onChange(h), setOpen(false))}
              className={cx(
                'h-8 rounded-lg text-[13.5px] font-medium tabular-nums max-[700px]:h-10',
                h === time ? 'bg-primary text-primary-fg' : 'text-fg hover:bg-k-10',
              )}
            >
              {h}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
