import Link from 'next/link';
import { More } from '@/features/dashboard/home-panels';
import { cx } from '@/components/ui';
import { panel } from '@/features/dashboard/styles';
import { money, number } from '@/lib/format';
import { PeriodPop } from './period-pop';
import type { OrderSummary } from './queries';

/**
 * "Zakazlar qayerda" on the home screen (B1.5, U39): all orders of the period (this month unless other days are
 * chosen) and how many are Uspeshka, still on their way, and Atkaz. Each row opens its tab of "Buyurtmalar".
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
  const days = custom ? `dan=${from}&gacha=${to}` : '';
  const page = (bolim?: string) => {
    const q = [bolim && `bolim=${bolim}`, days].filter(Boolean).join('&');
    return `/buyurtmalar${q ? `?${q}` : ''}`;
  };
  const rows = [
    { key: 'won', href: page('uspeshka'), label: 'Uspeshka', n: sum.won, total: sum.won_sum },
    { key: 'way', href: page(), label: 'Yo‘lda', n: sum.process, total: sum.process_sum },
    { key: 'lost', href: page('atkaz'), label: 'Atkaz', n: sum.lost, total: sum.lost_sum },
  ];
  return (
    <section
      data-panel
      data-orders-block
      aria-labelledby="orders-title"
      className={cx(panel, 'flex min-w-0 flex-col px-5 pt-2 pb-2 @min-[900px]:px-[22px]')}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 id="orders-title" className="text-[15px] leading-5 font-semibold">
          Zakazlar qayerda
        </h2>
        <More href={page()}>Hammasi</More>
      </div>
      <div className="-mt-0.5 mb-2.5 flex items-center justify-between gap-2">
        <span data-stat="Hamma zakazlar" className="text-[30px] leading-10 font-semibold whitespace-nowrap">
          <span data-value>{number(sum.count)} ta</span>
        </span>
        <PeriodPop from={from} to={to} custom={custom} total={money(sum.total)} />
      </div>
      <div aria-hidden className="mb-3 flex h-7 flex-none gap-0.5 overflow-hidden rounded-[5px]">
        {sum.count === 0 && <span className="flex-1 bg-n-avatar" />}
        {rows.map(
          (r) =>
            r.n > 0 && (
              <span
                key={r.key}
                className="min-w-1 rounded-[5px]"
                style={{ flex: r.n, background: `var(--ord-${r.key})` }}
              />
            ),
        )}
      </div>
      <ul aria-label="Zakazlar holati" className="flex flex-1 flex-col">
        {rows.map((r) => (
          <li key={r.key} className="flex min-h-[57px] flex-1 border-t border-line">
            <Link
              href={r.href}
              data-stat={r.label}
              className="group -mx-2 my-1 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 hover:bg-muted"
            >
              <span
                aria-hidden
                className="size-3 flex-none rounded-[4px]"
                style={{ background: `var(--ord-${r.key})` }}
              />
              <span className="min-w-0 flex-1 leading-[19px]">
                <b className="block text-[15px]">{r.label}</b>
                <span className="block truncate text-[13px] text-subtle">{money(r.total)}</span>
              </span>
              <span className="text-right leading-5 whitespace-nowrap">
                <b data-value className="block text-lg leading-5">
                  {number(r.n)} ta
                </b>
                <span className="text-[13px] text-subtle">{sum.count ? Math.round((100 * r.n) / sum.count) : 0}%</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
