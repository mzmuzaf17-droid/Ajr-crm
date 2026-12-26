'use client';
import type { ReactNode } from 'react';
import { usePop } from '@/components/use-pop';

/** A card that opens its details right under itself. */
export function CardPop({
  label,
  className,
  face,
  children,
}: {
  label: string;
  className: string;
  face: ReactNode;
  children: ReactNode;
}) {
  const { open, setOpen, box, button } = usePop<HTMLDivElement>();
  return (
    <div ref={box}>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={className}>
        {face}
      </button>
      {open && (
        <div
          role="region"
          aria-label={label}
          className="ajr-pop absolute top-[calc(100%+8px)] left-0 w-full min-w-[300px] rounded-[20px] bg-n-pop px-5 pt-2 pb-[18px] text-fg shadow-n-pop"
        >
          {children}
        </div>
      )}
    </div>
  );
}
