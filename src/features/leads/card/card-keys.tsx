'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { cx } from '@/components/ui';
import { isTypingTarget, SHORTCUT_EVENT, shortcutFor, type CardAction } from './shortcuts';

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

/** Ask another part of the card to do something, the same way a key does. */
export function cardAction(detail: CardAction) {
  window.dispatchEvent(new CustomEvent<CardAction>(SHORTCUT_EVENT, { detail }));
}

/** Run `handler` when one of `actions` is pressed on the lead card. */
export function useCardShortcut(actions: CardAction[], handler: (a: CardAction) => void) {
  const ref = useRef(handler);
  useEffect(() => {
    ref.current = handler;
  });
  const key = actions.join(',');
  useEffect(() => {
    const list = key.split(',');
    const on = (e: Event) => {
      const a = (e as CustomEvent<CardAction>).detail;
      if (list.includes(a)) ref.current(a);
    };
    window.addEventListener(SHORTCUT_EVENT, on);
    return () => window.removeEventListener(SHORTCUT_EVENT, on);
  }, [key]);
}

/** One listener for the whole card: J/K move in the list, the rest go to the card parts. Renders nothing. */
export function CardShortcuts({ prev, next }: { prev: string | null; next: string | null }) {
  const router = useRouter();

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
      cardAction(a);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [next, prev, router]);

  return null;
}
