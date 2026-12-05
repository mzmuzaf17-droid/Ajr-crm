'use client';
import { Keyboard } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Overlay } from '@/components/overlay';
import { cx } from '@/components/ui';
import { isTypingTarget, SHORTCUT_EVENT, SHORTCUTS, shortcutFor, type CardShortcut } from './shortcuts';

/** Small key hint next to a button label (hidden from screen readers: aria-keyshortcuts carries it). */
export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cx(
        'inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded border border-line bg-card px-1 font-sans text-xs leading-none font-semibold text-subtle',
        className,
      )}
    >
      {children}
    </kbd>
  );
}

/** Run `handler` when one of `actions` is pressed on the lead card. */
export function useCardShortcut(actions: CardShortcut[], handler: (a: CardShortcut) => void) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  const key = actions.join(',');
  useEffect(() => {
    const list = key.split(',');
    const on = (e: Event) => {
      const a = (e as CustomEvent<CardShortcut>).detail;
      if (list.includes(a)) ref.current(a);
    };
    window.addEventListener(SHORTCUT_EVENT, on);
    return () => window.removeEventListener(SHORTCUT_EVENT, on);
  }, [key]);
}

/** One listener for the whole card: J/K move in the list, "?" opens the help, the rest go to the card parts. */
export function CardShortcuts({ prev, next }: { prev: string | null; next: string | null }) {
  const router = useRouter();
  const [help, setHelp] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const a = shortcutFor(e, {
        typing:
          isTypingTarget(e.target as HTMLElement | null) ||
          isTypingTarget(document.activeElement as HTMLElement | null),
        dialog: !!document.querySelector('[role="dialog"][aria-modal="true"]'),
      });
      if (!a) return;
      if (a === 'next' || a === 'prev') {
        const href = a === 'next' ? next : prev;
        if (!href) return;
        e.preventDefault();
        router.push(href);
        return;
      }
      e.preventDefault();
      if (a === 'help') return setHelp(true);
      window.dispatchEvent(new CustomEvent<CardShortcut>(SHORTCUT_EVENT, { detail: a }));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, router]);

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setHelp(true)}
        aria-label="Tezkor tugmalar"
        aria-keyshortcuts="Shift+?"
        title="Tezkor tugmalar (?)"
        className="hidden h-7 shrink-0 items-center gap-1.5 rounded-lg border border-line px-2 text-xs font-semibold text-subtle hover:bg-muted hover:text-fg focus-visible:outline focus-visible:outline-primary lg:inline-flex"
      >
        <Keyboard className="size-3.5" aria-hidden />
        <Kbd className="h-4 min-w-4 border-0 bg-transparent px-0">?</Kbd>
      </button>
      {help && (
        <Overlay title="Tezkor tugmalar" onClose={() => setHelp(false)} returnFocus={trigger}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm">
            {SHORTCUTS.map((s) => (
              <div key={s.action} className="contents">
                <dt>
                  <kbd className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-line bg-muted px-1.5 font-sans text-sm font-semibold">
                    {s.key}
                  </kbd>
                </dt>
                <dd>{s.label}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-subtle">
            Matn yozayotganda tugmalar ishlamaydi. Izoh va vazifani Ctrl + Enter bilan saqlang.
          </p>
        </Overlay>
      )}
    </>
  );
}
