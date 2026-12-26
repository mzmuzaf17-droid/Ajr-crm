import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import { cx } from '@/components/ui';
import { panel } from '@/features/dashboard/styles';
import { date, money, number } from '@/lib/format';
import type { OrderSummary } from './queries';

/**
 * B1.5 "Buyurtmalar" on the home screen (docs/loyiha.md 17): all orders of the period (this month unless other days
 * are chosen) and how many are Uspeshka, Atkaz and still on their way. One strip; each number opens its tab.
 */
export function OrdersBlock({
  sum,
  from,
  to,
  custom,
}: {
  sum: OrderSummary;
  from: string;
  to: string;
  custom: boolean;
}) {
  const pct = (n: number) => (sum.count ? ` · ${Math.round((n * 100) / sum.count)}%` : '');
  const days = custom ? `dan=${from}&gacha=${to}` : '';
  const page = (bolim?: string) => {
    const q = [bolim && `bolim=${bolim}`, days].filter(Boolean).join('&');
    return `/buyurtmalar${q ? `?${q}` : ''}`;
  };
  const items = [
    {
      key: 'all',
      href: page(),
      label: 'Hamma zakazlar',
      value: `${number(sum.count)} ta`,
      sub: money(sum.total),
      tone: '',
    },
    {
      key: 'won',
      href: page('uspeshka'),
      label: 'Uspeshka',
      value: `${number(sum.won)} ta`,
      sub: `${money(sum.won_sum)}${pct(sum.won)}`,
      tone: 'text-success-strong',
    },
    {
      key: 'lost',
      href: page('atkaz'),
      label: 'Atkaz',
      value: `${number(sum.lost)} ta`,
      sub: `${money(sum.lost_sum)}${pct(sum.lost)}`,
      tone: 'text-danger',
    },
    {
      key: 'way',
      href: page(),
      label: 'Jarayonda (yo‘lda)',
      value: `${number(sum.process)} ta`,
      sub: money(sum.process_sum),
      tone: '',
    },
  ];
  return (
    <section
      data-panel
      data-orders-block
      aria-labelledby="orders-title"
      className={cx(panel, 'flex flex-none flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5')}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2 @max-[899px]:w-full">
        <h2 id="orders-title" className="text-[15px] leading-5 font-semibold">
          Buyurtmalar
          <span className="ml-1.5 text-[13px] font-normal text-subtle">
            {custom ? `${date(from)} — ${date(to)}` : 'shu oy'}
          </span>
        </h2>
        <FilterForm action="/" className="flex items-center gap-1.5">
          <DateField
            key={`dan-${from}`}
            name="dan"
            defaultValue={from}
            max={to}
            aria-label="Sanadan"
            compact
            className="w-32"
          />
          <DateField
            key={`gacha-${to}`}
            name="gacha"
            defaultValue={to}
            min={from}
            aria-label="Sanagacha"
            compact
            className="w-32"
          />
        </FilterForm>
        {custom && (
          <Link href="/" scroll={false} className="text-[13px] font-semibold text-primary">
            Shu oy
          </Link>
        )}
      </div>
      <ul className="grid min-w-0 flex-1 grid-cols-2 gap-1 @min-[640px]:grid-cols-4" aria-label="Zakazlar holati">
        {items.map((s) => (
          <li key={s.key} className="min-w-0">
            <Link href={s.href} data-stat={s.label} className="block rounded-xl px-2.5 py-1 hover:bg-muted">
              <span className="block truncate text-[12.5px] leading-[17px] text-subtle">{s.label}</span>
              <span className="block truncate leading-6">
                <b data-value className={cx('text-[17px] font-semibold tabular-nums', s.tone)}>
                  {s.value}
                </b>
                <span className="ml-1.5 text-[12.5px] text-subtle tabular-nums">{s.sub}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link href={page()} className="flex flex-none items-center text-[13px] font-semibold text-primary">
        Hammasi <ChevronRight className="size-4" aria-hidden />
      </Link>
    </section>
  );
}
