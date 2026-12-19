'use client';
import { X } from 'lucide-react';
import { useEffect, useEffectEvent } from 'react';
import { createPortal } from 'react-dom';
import { cx } from './ui';

/**
 * A short message floating at the bottom-left: it does not push the page around. "Saved" goes away by itself
 * after a few seconds; an error stays until closed or replaced. Render with key={message}, so a new message
 * starts its own timer.
 */
export function Toast({
  tone = 'success',
  onClose,
  children,
}: {
  tone?: 'success' | 'danger';
  onClose: () => void;
  children: React.ReactNode;
}) {
  const close = useEffectEvent(onClose);
  useEffect(() => {
    if (tone !== 'success') return;
    const t = window.setTimeout(() => close(), 4000);
    return () => window.clearTimeout(t);
  }, [tone]);
  const ok = tone === 'success';
  return createPortal(
    <div
      role={ok ? 'status' : 'alert'}
      className={cx(
        'ajr-toast fixed bottom-4 left-4 z-[70] flex max-w-[min(26rem,calc(100vw-2rem))] items-start gap-2 rounded-xl border px-3 py-2 text-sm font-semibold shadow-xl lg:left-24',
        ok
          ? 'pointer-events-none border-success-line bg-success-soft text-success-strong'
          : 'border-danger-line bg-danger-soft text-danger-strong',
      )}
    >
      <span className="min-w-0 py-0.5 break-words">{children}</span>
      {!ok && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Yopish"
          className="-my-0.5 -mr-1.5 grid size-7 shrink-0 place-items-center rounded-md hover:bg-danger/15 focus-visible:outline-2 focus-visible:outline-danger"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>,
    document.body,
  );
}
