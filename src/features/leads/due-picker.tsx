'use client';
import { useState } from 'react';
import { DateField, TimeField } from '@/components/date-time-fields';
import { cx } from '@/components/ui';
import { fromLocal, localDateISO, time } from '@/lib/format';
import { useNow } from '@/lib/use-now';
import { quickChoices, quickDue } from './due-times';

export { quickDue };

/** Next-call time: quick choices + exact date/time (Asia/Tashkent). Value is an ISO instant. */
export function DuePicker({
  value,
  onChange,
  label = 'Keyingi qo‘ng‘iroq vaqti',
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const [day, setDay] = useState(() => localDateISO(value));
  const [hm, setHm] = useState(() => time(value));
  const now = useNow();
  const set = (d: string, t: string) => {
    setDay(d);
    setHm(t);
    onChange(d && /^\d{2}:\d{2}$/.test(t) ? fromLocal(d, t).toISOString() : '');
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-semibold text-subtle">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {quickChoices(new Date(now)).map(([k, l]) => {
          const v = quickDue(k);
          const active = Math.abs(new Date(v).getTime() - new Date(value).getTime()) < 120_000;
          return (
            <button
              key={k}
              type="button"
              onClick={() => {
                onChange(v);
                setDay(localDateISO(v));
                setHm(time(v));
              }}
              className={cx(
                'min-h-8 rounded-full border px-3 text-xs font-semibold',
                active ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line hover:bg-muted',
              )}
            >
              {l}
            </button>
          );
        })}
      </div>
      <div className="flex gap-2">
        <DateField aria-label="Sana" className="flex-1" value={day} min={localDateISO()} onChange={(d) => set(d, hm)} />
        <TimeField aria-label="Vaqt" className="w-28 shrink-0" value={hm} onChange={(t) => set(day, t)} />
      </div>
    </fieldset>
  );
}
