'use client';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MONTHS, WEEKDAYS, dmy, monthGrid } from '@/lib/calendar';
import { localDateISO } from '@/lib/format';
import { cx, inputClass } from './ui';

/**
 * Date picker in Uzbek (S23, AC-154): kk.oo.yyyy, Uzbek month and weekday names.
 * `name` adds a hidden input, so it also works inside a plain GET form.
 */
export function DateField({
  id,
  name,
  value,
  onChange,
  min,
  placeholder = 'kk.oo.yyyy',
  clearable = true,
  className,
  'aria-label': ariaLabel,
}: {
  id?: string;
  name?: string;
  value: string;
  onChange?: (v: string) => void;
  min?: string;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const [val, setVal] = useState(value);
  const [open, setOpen] = useState(false);
  const today = localDateISO();
  const base = val || today;
  const [view, setView] = useState({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 });
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);
  const set = (v: string) => {
    setVal(v);
    onChange?.(v);
    setOpen(false);
  };
  const shift = (n: number) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));

  return (
    <div className={cx('relative', className)} ref={box}>
      {name && <input type="hidden" name={name} value={val} />}
      <button
        id={id}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          const b = val || today;
          setView({ y: Number(b.slice(0, 4)), m: Number(b.slice(5, 7)) - 1 });
          setOpen((o) => !o);
        }}
        className={cx(inputClass, 'flex items-center gap-2 text-left', !val && 'text-subtle/70')}
      >
        <CalendarDays size={16} className="shrink-0 text-subtle" aria-hidden="true" />
        <span className="flex-1 tabular-nums">{val ? dmy(val) : placeholder}</span>
      </button>
      {clearable && val && (
        <button
          type="button"
          onClick={() => set('')}
          className="absolute top-1/2 right-2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:bg-muted"
          aria-label="Sanani tozalash"
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
      {open && (
        <div role="dialog" aria-label="Sana tanlash" className="absolute left-0 z-50 mt-2 w-72 rounded-2xl border border-line bg-card p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <button type="button" onClick={() => shift(-1)} className="flex size-8 items-center justify-center rounded-lg hover:bg-muted" aria-label="Oldingi oy">
              <ChevronLeft size={16} aria-hidden="true" />
            </button>
            <span className="text-sm font-semibold">
              {MONTHS[view.m]} {view.y}
            </span>
            <button type="button" onClick={() => shift(1)} className="flex size-8 items-center justify-center rounded-lg hover:bg-muted" aria-label="Keyingi oy">
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-0.5 text-center text-xs">
            {WEEKDAYS.map((w) => (
              <span key={w} className="py-1 font-semibold text-subtle">
                {w}
              </span>
            ))}
            {monthGrid(view.y, view.m)
              .flat()
              .map((d) => {
                const inMonth = Number(d.slice(5, 7)) - 1 === view.m;
                const off = !!min && d < min;
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={off}
                    onClick={() => set(d)}
                    aria-label={dmy(d)}
                    aria-pressed={d === val}
                    className={cx(
                      'h-8 rounded-lg tabular-nums disabled:cursor-not-allowed disabled:opacity-30',
                      d === val ? 'bg-primary font-bold text-white' : 'hover:bg-muted',
                      !inMonth && d !== val && 'text-subtle/50',
                      d === today && d !== val && 'ring-1 ring-primary',
                    )}
                  >
                    {Number(d.slice(8, 10))}
                  </button>
                );
              })}
          </div>
          <div className="mt-2 flex justify-between border-t border-line pt-2 text-xs font-semibold">
            <button type="button" className="text-primary-strong hover:underline" onClick={() => set(today)} disabled={!!min && today < min}>
              Bugun
            </button>
            <button type="button" className="text-subtle hover:underline" onClick={() => setOpen(false)}>
              Yopish
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
