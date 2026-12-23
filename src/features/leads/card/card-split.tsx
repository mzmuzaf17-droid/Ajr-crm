'use client';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CARD_SPLIT_COOKIE, CARD_SPLIT_MAX, CARD_SPLIT_MIN, clampSplit } from '@/lib/ui-prefs';

/**
 * Lead card body: client pane | splitter | activity (V7-8). On wide screens the client pane is 20 … 30 % of the
 * card; drag the splitter or use ← → (1 %), Home / End. The choice is kept in a cookie (the server reads it,
 * so the first paint has no jump). Phones: one column, no splitter.
 */
export function CardSplit({ initial, left, right }: { initial: number; left: ReactNode; right: ReactNode }) {
  const [width, setWidth] = useState(initial);
  const grid = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const latest = useRef(initial);

  const set = (v: number, keep: boolean) => {
    const w = clampSplit(v);
    latest.current = w;
    setWidth(w);
    if (keep) document.cookie = `${CARD_SPLIT_COOKIE}=${w}; path=/; max-age=31536000; samesite=lax`;
  };
  const fromPointer = (x: number) => {
    const r = grid.current?.getBoundingClientRect();
    if (r && r.width > 0) set(((x - r.left) / r.width) * 100, false);
  };

  return (
    <div
      ref={grid}
      data-card-split
      style={{ '--client-w': `${width}%` } as CSSProperties}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:h-[max(24rem,calc(100dvh-88px))] lg:grid-cols-[minmax(17.5rem,var(--client-w))_0.75rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-0"
    >
      {left}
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
          e.currentTarget.focus();
          dragging.current = true;
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX)}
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
          const step =
            e.key === 'ArrowLeft' || e.key === 'ArrowDown'
              ? width - 1
              : e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? width + 1
                : e.key === 'Home'
                  ? CARD_SPLIT_MIN
                  : e.key === 'End'
                    ? CARD_SPLIT_MAX
                    : null;
          if (step === null) return;
          e.preventDefault();
          set(step, true);
        }}
        className="group hidden cursor-col-resize touch-none items-center justify-center rounded-full outline-none select-none lg:flex"
      >
        <span
          aria-hidden
          className="h-10 w-1 rounded-full bg-line/60 transition-colors group-hover:bg-primary group-focus-visible:bg-primary group-active:bg-primary"
        />
      </div>
      {right}
    </div>
  );
}
