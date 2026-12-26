'use client';
import { CalendarDays } from 'lucide-react';
import Link from 'next/link';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import { usePop } from '@/components/use-pop';
import { rangeLabel } from '@/lib/calendar';

/** The days "Zakazlar qayerda" counts: this month, or own days (`?dan=…&gacha=…`). A chosen day applies at once. */
export function PeriodPop({ from, to, custom, total }: { from: string; to: string; custom: boolean; total: string }) {
  const { open, setOpen, box, button } = usePop<HTMLDivElement>();
  const label = custom ? rangeLabel(from, to) : 'Shu oy';
  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`Kunlarni tanlash: ${label}`}
        onClick={() => setOpen(!open)}
        className="flex h-[34px] items-center gap-[7px] rounded-[17px] bg-muted pr-[13px] pl-[11px] text-[13px] font-semibold whitespace-nowrap hover:bg-primary-soft hover:text-primary-strong touch:h-11 touch:rounded-[22px]"
      >
        <CalendarDays className="size-[15px]" aria-hidden />
        {label}
      </button>
      {open && (
        <div
          role="region"
          aria-label="Kunlarni tanlash"
          className="ajr-pop absolute top-[calc(100%+6px)] right-0 z-20 w-[300px] rounded-[20px] bg-n-pop p-4 shadow-n-pop"
        >
          <FilterForm
            action="/"
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-[13px] text-subtle"
          >
            <span aria-hidden>Sanadan</span>
            <DateField key={`dan-${from}`} name="dan" defaultValue={from} max={to} aria-label="Sanadan" compact />
            <span aria-hidden>Sanagacha</span>
            <DateField key={`gacha-${to}`} name="gacha" defaultValue={to} min={from} aria-label="Sanagacha" compact />
          </FilterForm>
          <div className="mt-3 flex h-9 items-center justify-between gap-2 text-[13px]">
            <span className="text-subtle">
              Jami <b className="text-fg tabular-nums">{total}</b>
            </span>
            {custom && (
              <Link
                href="/"
                scroll={false}
                className="flex h-9 items-center rounded-full px-2 font-semibold text-[var(--link)] hover:underline"
              >
                Shu oy
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
