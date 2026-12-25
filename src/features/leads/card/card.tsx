'use client';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { ProductOption } from '@/components/app-shell';
import { CARD_SPLIT_COOKIE, CARD_SPLIT_MAX, CARD_SPLIT_MIN, clampSplit } from '@/lib/ui-prefs';
import { OrderWindow, type OrderFix } from '../order-window';
import type { OrderStart } from '../queries';
import { useCard } from './card-context';

/** The two sides of the card. On a wide screen the line between them can be moved (drag it, or ← →): 20 … 30 %. */
export function CardBody({ initial, left, right }: { initial: number; left: ReactNode; right: ReactNode }) {
  const [width, setWidth] = useState(initial);
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const latest = useRef(initial);
  const set = (v: number, keep: boolean) => {
    const w = clampSplit(v);
    latest.current = w;
    setWidth(w);
    // Read on the server, so the first paint already has the chosen width.
    if (keep) document.cookie = `${CARD_SPLIT_COOKIE}=${w}; path=/; max-age=31536000; samesite=lax`;
  };
  return (
    <div
      ref={box}
      data-card-split
      style={{ '--client-w': `${width}%` } as CSSProperties}
      className="flex flex-1 flex-wrap items-stretch"
    >
      {left}
      <div className="relative flex min-w-0 flex-[9999_1_440px] max-[700px]:flex-[1_1_100%]">
        <div
          role="separator"
          aria-label="Panel kengligi"
          aria-orientation="vertical"
          aria-valuemin={CARD_SPLIT_MIN}
          aria-valuemax={CARD_SPLIT_MAX}
          aria-valuenow={width}
          aria-valuetext={`Mijoz paneli ${width}%`}
          tabIndex={0}
          title="Mijoz paneli kengligi: torting yoki ← → tugmalari"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.currentTarget.setPointerCapture(e.pointerId);
            e.currentTarget.focus({ preventScroll: true });
            dragging.current = true;
          }}
          onPointerMove={(e) => {
            const r = dragging.current && box.current?.getBoundingClientRect();
            if (r && r.width > 0) set(((e.clientX - r.left) / r.width) * 100, false);
          }}
          onPointerUp={(e) => {
            if (!dragging.current) return;
            dragging.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
            set(latest.current, true);
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          onKeyDown={(e) => {
            const to = {
              ArrowLeft: width - 1,
              ArrowDown: width - 1,
              ArrowRight: width + 1,
              ArrowUp: width + 1,
              Home: CARD_SPLIT_MIN,
              End: CARD_SPLIT_MAX,
            }[e.key];
            if (to === undefined) return;
            e.preventDefault();
            set(to, true);
          }}
          className="group absolute inset-y-0 -left-1.5 z-[2] flex w-3 cursor-col-resize touch-none items-center justify-center rounded-full outline-none select-none max-[720px]:hidden"
        >
          {/* Seen only while it is used: the picture has just the line here. */}
          <span
            aria-hidden
            className="h-10 w-1 rounded-full group-hover:bg-k-dim group-focus-visible:bg-k-accent group-active:bg-k-accent"
          />
        </div>
        {right}
      </div>
    </div>
  );
}

export function CardOrder({
  start,
  fix,
  products,
}: {
  start: OrderStart;
  /** the order of this lead, when it can be corrected and sent again */
  fix: OrderFix | null;
  products: ProductOption[];
}) {
  const { order, closeOrder, saveOrder } = useCard();
  if (!order) return null;
  return <OrderWindow start={start} fix={fix} products={products} onSave={saveOrder} onClose={closeOrder} />;
}
