'use client';
import { Check, Palette } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useRef, useState } from 'react';
import { AUTO_THEME, THEMES } from '@/lib/themes';
import { useMounted } from '@/lib/use-now';
import { cx } from './ui';

const CHOICES = [...THEMES, AUTO_THEME];

/** The look's own colours: the class puts its tokens on this small sample ("Avto" shows day and night). */
export function ThemeSample({ id }: { id: string }) {
  const one = (theme: string) => (
    <span key={theme} className={cx(theme, 'flex min-w-0 flex-1 items-end')} style={{ background: 'var(--page)' }}>
      <span className="h-2.5 flex-1 bg-primary" />
      <span className="h-2.5 flex-1 bg-action" />
    </span>
  );
  return (
    <span aria-hidden className="flex h-7 w-9 shrink-0 overflow-hidden rounded-lg border border-line">
      {id === AUTO_THEME.id ? [one('light'), one('dark')] : one(id)}
    </span>
  );
}

/** The look of the CRM: a button with a short list. Up / Down move, Enter picks, Esc closes. */
export function ThemeMenu({
  className,
  boxClassName = 'relative',
}: {
  className?: string;
  /** what the list hangs from: the button itself, or (with "static") the panel around it */
  boxClassName?: string;
}) {
  const { theme, setTheme } = useTheme();
  const mounted = useMounted();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = CHOICES.find((c) => c.id === theme) ?? AUTO_THEME;
  const label = mounted ? `Rang: ${current.name}` : 'Rang';

  useEffect(() => {
    if (!open) return;
    box.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = () => {
    setOpen(false);
    trigger.current?.focus();
  };

  return (
    <div
      ref={box}
      className={boxClassName}
      onKeyDown={(e) => {
        if (!open) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          return close();
        }
        const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]'));
        const i = items.indexOf(document.activeElement as HTMLElement);
        const next =
          e.key === 'ArrowDown'
            ? (i + 1) % items.length
            : e.key === 'ArrowUp'
              ? (i + items.length - 1) % items.length
              : e.key === 'Home'
                ? 0
                : e.key === 'End'
                  ? items.length - 1
                  : -1;
        if (next < 0) return;
        e.preventDefault();
        items[next]?.focus();
      }}
      onBlur={(e) => {
        if (open && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={className}
      >
        <Palette className="size-[18px]" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Rang"
          className="absolute top-[calc(100%+6px)] right-0 z-40 flex w-60 flex-col gap-0.5 rounded-2xl border border-line bg-card p-1.5 text-left shadow-xl"
        >
          {CHOICES.map((c) => (
            <button
              key={c.id}
              type="button"
              role="menuitemradio"
              aria-checked={current.id === c.id}
              tabIndex={-1}
              onClick={() => {
                setTheme(c.id);
                close();
              }}
              className={cx(
                'flex min-h-11 items-center gap-3 rounded-xl px-2 text-fg focus-visible:bg-muted hover:bg-muted',
                current.id === c.id && 'bg-primary-soft hover:bg-primary-soft focus-visible:bg-primary-soft',
              )}
            >
              <ThemeSample id={c.id} />
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-sm leading-5 font-semibold">{c.name}</span>
                <span className="block text-xs leading-4 text-subtle">{c.hint}</span>
              </span>
              {current.id === c.id && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
