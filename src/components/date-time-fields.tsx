'use client';
import { CalendarDays, ChevronLeft, ChevronRight, Clock, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import {
  MONTHS,
  WEEKDAYS,
  addDays,
  addMonths,
  dayLabel,
  dayLabelLong,
  monthGrid,
  parseTime,
  stepTime,
  timeSlots,
  weekday,
} from '@/lib/calendar';
import { localDateISO } from '@/lib/format';
import { cx, inputClass } from './ui';

/*
 * Date and time fields in Uzbek, 24-hour (docs/loyiha.md U21). They replace the browser's
 * <input type="date|time">, which shows "12/19/2026" and "10:00 AM" on many computers.
 * Values stay the same as the native inputs: "YYYY-MM-DD" and "HH:MM" (Asia/Tashkent local).
 * With `name` a hidden input carries the value, so they work in plain GET forms too.
 */

const POP_GAP = 6;

/**
 * A floating panel (position: fixed) next to `anchor`: below it, or above when there is no room below.
 * Fixed, so a scrolling card panel or a dialog never cuts it off. Placed by writing its style directly.
 */
function Popover({
  anchor,
  className,
  children,
  ...rest
}: { anchor: RefObject<HTMLElement | null> } & ComponentProps<'div'>) {
  const pop = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const a = anchor.current?.getBoundingClientRect();
      const p = pop.current;
      if (!a || !p) return;
      const h = p.offsetHeight;
      const w = p.offsetWidth;
      const below = window.innerHeight - a.bottom - POP_GAP;
      const top = below >= h || a.top - POP_GAP < h ? a.bottom + POP_GAP : a.top - POP_GAP - h;
      p.style.top = `${Math.max(8, Math.min(top, window.innerHeight - h - 8))}px`;
      p.style.left = `${Math.max(8, Math.min(a.left, window.innerWidth - w - 8))}px`;
      p.style.visibility = 'visible';
    };
    place();
    // The calendar grows by a week in some months: keep it in place when its size changes.
    const size = new ResizeObserver(place);
    if (pop.current) size.observe(pop.current);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      size.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);
  return (
    <div
      ref={pop}
      {...rest}
      style={{ top: 0, left: 0, visibility: 'hidden' }}
      className={cx('fixed z-[60]', className)}
    >
      {children}
    </div>
  );
}

/** Closes on a click outside `box`. */
function useOutside(open: boolean, box: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) close();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
    };
  }, [open, box, close]);
}

export function DateField({
  id,
  name,
  value,
  defaultValue,
  onChange,
  min,
  max,
  placeholder = 'Sanani tanlang',
  clearable = false,
  compact = false,
  className,
  buttonClass = inputClass,
  format = dayLabel,
  'aria-label': ariaLabel,
  'aria-invalid': ariaInvalid,
}: {
  id?: string;
  name?: string;
  /** Controlled value ("YYYY-MM-DD" or ""). Without it the field keeps its own value (use `defaultValue`). */
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  clearable?: boolean;
  /** The look of the field when it is not a common input. */
  buttonClass?: string;
  /** How the chosen day is written. */
  format?: (day: string) => string;
  /** Smaller height for dense rows. */
  compact?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue ?? '');
  const val = value ?? own;
  const [open, setOpen] = useState(false);
  const today = localDateISO();
  const [cursor, setCursor] = useState(val || today);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const close = useCallback((focus = false) => {
    setOpen(false);
    if (focus) trigger.current?.focus();
  }, []);
  useOutside(open, box, close);

  const allowed = (d: string) => (!min || d >= min) && (!max || d <= max);
  const set = (v: string) => {
    setOwn(v);
    onChange?.(v);
    close(true);
    // Inside a FilterForm the chosen day applies at once (after the hidden field has it).
    const form = box.current?.closest<HTMLFormElement>('form[data-auto]');
    if (form) window.setTimeout(() => form.requestSubmit());
  };
  // Focus follows the cursor day while the calendar is open (roving tabindex).
  useEffect(() => {
    if (open) grid.current?.querySelector<HTMLButtonElement>(`[data-day="${cursor}"]`)?.focus();
  }, [open, cursor]);

  const onGridKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      PageUp: () => addMonths(cursor, -1),
      PageDown: () => addMonths(cursor, 1),
      Home: () => addDays(cursor, -weekday(cursor)),
      End: () => addDays(cursor, 6 - weekday(cursor)),
    };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      setCursor(move());
    }
  };
  const [y, m] = [Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)) - 1];
  const height = compact ? 'min-h-8 rounded-lg px-2 text-[13px]' : '';

  return (
    <div className={cx('relative min-w-0', className)} ref={box}>
      {name && <input type="hidden" name={name} value={val} />}
      <button
        ref={trigger}
        id={id}
        type="button"
        data-date-field
        data-value={val}
        aria-label={ariaLabel ? `${ariaLabel}: ${val ? dayLabelLong(val) : 'tanlanmagan'}` : undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-invalid={ariaInvalid || undefined}
        onClick={() => {
          setCursor(val || (min && today < min ? min : today));
          setOpen((o) => !o);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setCursor(val || today);
            setOpen(true);
          }
        }}
        className={cx(
          buttonClass,
          height,
          'flex items-center gap-2 text-left whitespace-nowrap',
          clearable && val && 'pr-9',
          ariaInvalid && 'border-danger',
        )}
      >
        <CalendarDays className="size-4 shrink-0 text-subtle" aria-hidden />
        <span className={cx('min-w-0 flex-1 truncate', !val && 'text-subtle/80')}>
          {val ? format(val) : placeholder}
        </span>
      </button>
      {clearable && val && (
        <button
          type="button"
          onClick={() => set('')}
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:bg-muted hover:text-fg"
          aria-label="Sanani tozalash"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
      {open && (
        <Popover
          anchor={trigger}
          role="dialog"
          aria-label="Sana tanlash"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              close(true);
            }
          }}
          className="w-[17.5rem] rounded-2xl border border-line bg-card p-3 text-fg shadow-2xl"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, -1))}
              className="flex size-8 items-center justify-center rounded-lg hover:bg-muted"
              aria-label="Oldingi oy"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <span className="text-sm font-semibold" aria-live="polite">
              {MONTHS[m]} {y}
            </span>
            <button
              type="button"
              onClick={() => setCursor(addMonths(cursor, 1))}
              className="flex size-8 items-center justify-center rounded-lg hover:bg-muted"
              aria-label="Keyingi oy"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
          <div
            ref={grid}
            role="grid"
            aria-label={`${MONTHS[m]} ${y}`}
            onKeyDown={onGridKey}
            className="text-center text-xs"
          >
            <div role="row" className="grid grid-cols-7 gap-0.5">
              {WEEKDAYS.map((w, i) => (
                <span
                  key={w}
                  role="columnheader"
                  className={cx('py-1 font-semibold', i === 6 ? 'text-danger' : 'text-subtle')}
                >
                  {w}
                </span>
              ))}
            </div>
            {monthGrid(y, m).map((week) => (
              <div key={week[0]} role="row" className="grid grid-cols-7 gap-0.5">
                {week.map((d) => {
                  const inMonth = Number(d.slice(5, 7)) - 1 === m;
                  const ok = allowed(d);
                  const picked = d === val;
                  return (
                    <span key={d} role="gridcell" aria-selected={picked}>
                      <button
                        type="button"
                        data-day={d}
                        tabIndex={d === cursor ? 0 : -1}
                        disabled={!ok}
                        onClick={() => set(d)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (ok) set(d);
                          }
                        }}
                        aria-label={dayLabelLong(d)}
                        aria-current={d === today ? 'date' : undefined}
                        className={cx(
                          'h-8 w-full rounded-lg tabular-nums focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-30',
                          picked ? 'bg-primary font-bold text-primary-fg' : 'hover:bg-muted',
                          !inMonth && !picked && 'text-subtle/60',
                          d === today && !picked && 'font-bold ring-1 ring-primary ring-inset',
                        )}
                      >
                        {Number(d.slice(8, 10))}
                      </button>
                    </span>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2 text-xs font-semibold">
            <span className="flex gap-3">
              <button
                type="button"
                className="text-primary-strong hover:underline disabled:opacity-40"
                onClick={() => set(today)}
                disabled={!allowed(today)}
              >
                Bugun
              </button>
              <button
                type="button"
                className="text-primary-strong hover:underline disabled:opacity-40"
                onClick={() => set(addDays(today, 1))}
                disabled={!allowed(addDays(today, 1))}
              >
                Ertaga
              </button>
            </span>
            <button type="button" className="text-subtle hover:underline" onClick={() => close(true)}>
              Yopish
            </button>
          </div>
        </Popover>
      )}
    </div>
  );
}

const SLOTS = timeSlots('00:00', '24:00');

export function TimeField({
  id,
  name,
  value,
  defaultValue,
  onChange,
  compact = false,
  className,
  'aria-label': ariaLabel = 'Vaqt',
  'aria-invalid': ariaInvalid,
}: {
  id?: string;
  name?: string;
  /** Controlled value ("HH:MM" or ""). */
  value?: string;
  defaultValue?: string;
  onChange?: (v: string) => void;
  compact?: boolean;
  className?: string;
  'aria-label'?: string;
  'aria-invalid'?: boolean;
}) {
  const [own, setOwn] = useState(defaultValue ?? '');
  const val = value ?? own;
  const [text, setText] = useState(val);
  const [seen, setSeen] = useState(val);
  // A new value from outside (a quick choice) replaces what is typed.
  if (val !== seen) {
    setSeen(val);
    setText(val);
  }
  const [open, setOpen] = useState(false);
  const [bad, setBad] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();
  const close = useCallback(() => setOpen(false), []);
  useOutside(open, box, close);

  const commit = (v: string) => {
    setOwn(v);
    setSeen(v);
    setText(v);
    setBad(false);
    onChange?.(v);
  };
  // Scroll the list to the chosen (or next) quarter hour.
  useEffect(() => {
    if (!open) return;
    const near = val ? stepTime(val, -15) : '08:45';
    list.current
      ?.querySelector<HTMLElement>(`[data-slot="${val && SLOTS.includes(val) ? val : stepTime(near, 15)}"]`)
      ?.scrollIntoView({
        block: 'center',
      });
  }, [open, val]);

  const height = compact ? 'min-h-8 rounded-lg px-2 text-[13px]' : '';
  return (
    <div className={cx('relative min-w-0', className)} ref={box}>
      {name && <input type="hidden" name={name} value={val} />}
      <input
        ref={input}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        maxLength={5}
        placeholder="ss:dd"
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid || bad || undefined}
        role="combobox"
        aria-autocomplete="none"
        aria-controls={listId}
        aria-expanded={open}
        data-time-field
        value={text}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          setBad(false);
          if (t.trim() === '') return commit('');
          // Complete times ("14:30", "1430") count at once, so Enter or "Saqlash" never reads an old value.
          if (/^\d{1,2}[:.]\d{2}$|^\d{4}$/.test(t.trim())) {
            const p = parseTime(t);
            if (p) {
              setOwn(p);
              setSeen(p);
              onChange?.(p);
            }
          }
        }}
        onBlur={() => {
          if (text.trim() === '') return;
          const p = parseTime(text);
          if (p) commit(p);
          else setBad(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            commit(stepTime(parseTime(text) ?? val ?? '09:00', e.key === 'ArrowUp' ? 15 : -15));
          } else if (e.key === 'Escape' && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
        className={cx(inputClass, height, 'pr-9 tabular-nums', (ariaInvalid || bad) && 'border-danger')}
      />
      <button
        type="button"
        tabIndex={-1}
        aria-label="Vaqtni ro‘yxatdan tanlash"
        onClick={() => {
          setOpen((o) => !o);
          input.current?.focus();
        }}
        className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-subtle hover:bg-muted hover:text-fg"
      >
        <Clock className="size-4" aria-hidden />
      </button>
      {bad && (
        <span role="alert" className="mt-1 block text-xs font-semibold text-danger">
          Vaqtni 24 soatda yozing, masalan 14:30
        </span>
      )}
      {open && (
        <Popover anchor={input} className="w-28 rounded-xl border border-line bg-card p-1 shadow-2xl">
          <ul ref={list} id={listId} role="listbox" aria-label="Vaqtlar" className="max-h-60 overflow-y-auto">
            {SLOTS.map((s) => (
              <li key={s} role="option" aria-selected={s === val} data-slot={s}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    commit(s);
                    setOpen(false);
                  }}
                  className={cx(
                    'w-full rounded-lg px-3 py-1.5 text-left text-sm tabular-nums',
                    s === val ? 'bg-primary font-semibold text-primary-fg' : 'hover:bg-muted',
                  )}
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
        </Popover>
      )}
    </div>
  );
}
