'use client';
import { X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { cx } from './ui';

const stack: symbol[] = [];
let previousOverflow = '';
let previousGutter = '';

/** What every dialog does: the page behind it stands still, Tab stays inside, Esc closes, focus comes back after. */
export function useDialog(onClose: () => void, returnFocus?: React.RefObject<HTMLElement | null>) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  const triggerRef = useRef(returnFocus);
  // Layout effects: Esc and Tab already work in the first moment the dialog can be seen.
  useLayoutEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useLayoutEffect(() => {
    const active = document.activeElement as HTMLElement | null;
    const container = box.current;
    if (!container) return;
    const prev = triggerRef.current?.current ?? (active && !container.contains(active) ? active : null);
    const me = Symbol('overlay');
    const root = document.documentElement;
    if (stack.length === 0) {
      previousOverflow = root.style.overflowY;
      previousGutter = root.style.scrollbarGutter;
      // The page keeps the room of its scroll bar while it cannot scroll, so nothing jumps sideways.
      if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable';
      root.style.overflowY = 'hidden';
    }
    stack.push(me);
    if (!container.contains(document.activeElement)) container.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const targets = Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], input:not([type="hidden"]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]',
        ),
      ).filter(
        (node) =>
          node.tabIndex >= 0 &&
          node.getClientRects().length > 0 &&
          getComputedStyle(node).visibility === 'visible' &&
          !node.closest('[inert]'),
      );
      const first = targets[0];
      const last = targets.at(-1);
      if (!first || !last) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }
      if (!targets.includes(document.activeElement as HTMLElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const index = stack.indexOf(me);
      const wasTop = index === stack.length - 1;
      if (index >= 0) stack.splice(index, 1);
      if (stack.length === 0) {
        root.style.overflowY = previousOverflow;
        root.style.scrollbarGutter = previousGutter;
      }
      if (wasTop && prev?.isConnected) prev.focus({ preventScroll: true });
    };
  }, []);
  return box;
}

/** Centered dialog or right-side panel. Esc and the backdrop close it; focus moves inside and comes back. */
export function Overlay({
  title,
  onClose,
  side = false,
  children,
  wide = false,
  returnFocus,
}: {
  title: string;
  onClose: () => void;
  side?: boolean;
  wide?: boolean;
  returnFocus?: React.RefObject<HTMLElement | null>;
  children: React.ReactNode;
}) {
  const box = useDialog(onClose, returnFocus);
  return (
    <div
      className={cx('fixed inset-0 z-50 flex', side ? 'justify-end' : 'items-center justify-center p-4')}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Yopish"
        className="ajr-veil fixed inset-0 bg-[rgb(18_14_31/0.45)]"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={box}
        tabIndex={-1}
        className={cx(
          'relative flex max-h-full min-h-0 min-w-0 flex-col overflow-hidden bg-card shadow-2xl outline-none',
          side
            ? 'ajr-pop h-full w-full max-w-[640px] border-l border-line'
            : cx('ajr-pop w-full rounded-2xl border border-line', wide ? 'max-w-2xl' : 'max-w-lg'),
        )}
      >
        <div className="relative z-10 flex shrink-0 items-center justify-between gap-3 border-b border-line bg-card px-5 py-3">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-full text-subtle hover:bg-muted"
            aria-label="Yopish"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-4 overflow-y-auto overscroll-y-contain p-5">{children}</div>
      </div>
    </div>
  );
}
