'use client';
import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { cx } from './ui';

const stack: symbol[] = [];

/** Centered dialog or right-side panel. Esc and the backdrop close it; focus moves inside and comes back. */
export function Overlay({
  title,
  onClose,
  side = false,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  side?: boolean;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const me = Symbol('overlay');
    stack.push(me);
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && stack[stack.length - 1] === me) closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(me), 1);
      prev?.focus?.();
    };
  }, []);
  return (
    <div
      className={cx(
        'fixed inset-0 z-50 flex',
        side ? 'justify-end' : 'items-start justify-center overflow-y-auto p-4 sm:items-center',
      )}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <button
        type="button"
        aria-label="Yopish"
        className="fixed inset-0 bg-[rgb(18_14_31/0.45)]"
        onClick={onClose}
        tabIndex={-1}
      />
      <div
        ref={box}
        tabIndex={-1}
        className={cx(
          'relative flex flex-col bg-card shadow-2xl outline-none',
          side
            ? 'h-full w-full max-w-[640px] overflow-y-auto border-l border-line'
            : cx('w-full rounded-[20px] border border-line', wide ? 'max-w-2xl' : 'max-w-lg'),
        )}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line bg-card px-5 py-3">
          <h2 className="text-base font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-lg text-subtle hover:bg-muted"
            aria-label="Yopish"
          >
            <X className="size-5" aria-hidden />
          </button>
        </div>
        <div className="flex flex-col gap-4 p-5">{children}</div>
      </div>
    </div>
  );
}
