'use client';
import { useState } from 'react';
import { cx, inputClass } from '@/components/ui';
import { fromLocal, localDateISO, time } from '@/lib/format';
import { quickDue } from './due-times';

export { quickDue };

const CHOICES = [
  ['1h', '1 soatdan keyin'],
  ['evening', 'Bugun 18:00'],
  ['tomorrow', 'Ertaga 10:00'],
  ['3days', '3 kundan keyin'],
] as const;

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
  const set = (d: string, t: string) => {
    setDay(d);
    setHm(t);
    onChange(d && /^\d{2}:\d{2}$/.test(t) ? fromLocal(d, t).toISOString() : '');
  };
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-xs font-semibold text-subtle">{label}</legend>
      <div className="flex flex-wrap gap-1.5">
        {CHOICES.map(([k, l]) => {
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
        <input
          type="date"
          aria-label="Sana"
          className={inputClass}
          value={day}
          min={localDateISO()}
          onChange={(e) => set(e.target.value, hm)}
        />
        <input
          type="time"
          aria-label="Vaqt"
          className={cx(inputClass, 'max-w-32')}
          value={hm}
          onChange={(e) => set(day, e.target.value)}
        />
      </div>
    </fieldset>
  );
}
