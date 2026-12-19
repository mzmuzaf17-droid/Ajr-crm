import Link from 'next/link';
import { Card, cx } from '@/components/ui';
import { money, number, pct } from '@/lib/format';

/** One line of public.buyout_report() (B1.3, docs/loyiha.md 17). */
export interface BuyoutLine {
  key?: string | null;
  name: string;
  orders: number;
  confirmed_sum: number;
  handed: number;
  delivered: number;
  delivered_sum: number;
  returned: number;
  in_transit: number;
  pay_confirmed?: number;
  pay_delivered?: number;
}
export interface BuyoutReport {
  totals: BuyoutLine & { not_sent: number };
  by_operator: BuyoutLine[];
  by_product: BuyoutLine[];
  by_source: BuyoutLine[];
  by_region: BuyoutLine[];
  by_courier: BuyoutLine[];
}

export const CUTS = [
  ['operator', 'Operator'],
  ['mahsulot', 'Mahsulot'],
  ['manba', 'Manba'],
  ['viloyat', 'Viloyat'],
  ['kuryer', 'Kuryer'],
] as const;
export type Cut = (typeof CUTS)[number][0];

const ROWS: Record<Cut, keyof Omit<BuyoutReport, 'totals'>> = {
  operator: 'by_operator',
  mahsulot: 'by_product',
  manba: 'by_source',
  viloyat: 'by_region',
  kuryer: 'by_courier',
};

/** Orders confirmed in the period: how many went to a courier and how many the customer kept. */
export function Buyout({ r, cut, hrefFor }: { r: BuyoutReport; cut: Cut; hrefFor: (cut: Cut) => string }) {
  const t = r.totals;
  const rows = r[ROWS[cut]];
  const pay = cut === 'operator';
  // Not-sent orders have no courier: the courier cut's total is only the handed ones.
  const sum = (f: (x: BuyoutLine) => number) => rows.reduce((s, x) => s + f(x), 0);
  const foot: BuyoutLine =
    cut === 'kuryer'
      ? { ...t, orders: t.handed, confirmed_sum: sum((x) => x.confirmed_sum) }
      : pay
        ? { ...t, pay_confirmed: sum((x) => x.pay_confirmed ?? 0), pay_delivered: sum((x) => x.pay_delivered ?? 0) }
        : t;
  return (
    <Card aria-labelledby="buyout-title" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <h2 id="buyout-title" className="text-[15px] font-bold">
            Yetkazish va vykup
          </h2>
          <p className="text-xs text-subtle">
            Shu davrda tasdiqlangan buyurtmalar. Vykup = yetkazildi ÷ kuryerga berildi
          </p>
        </div>
        <nav className="flex flex-wrap rounded-xl border border-line bg-card p-1" aria-label="Kesim">
          {CUTS.map(([k, l]) => (
            <Link
              key={k}
              href={hrefFor(k)}
              aria-current={cut === k ? 'page' : undefined}
              className={cx(
                'flex min-h-8 items-center rounded-lg px-3 text-sm font-semibold',
                cut === k ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
              )}
            >
              {l}
            </Link>
          ))}
        </nav>
      </div>

      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-4 [&>div]:bg-card [&>div]:px-5 [&>div]:py-3">
        <div>
          <dt className="text-xs font-semibold text-subtle">Vykup</dt>
          <dd className="text-2xl font-bold tabular-nums" data-testid="buyout-kpi">
            {pct(t.delivered, t.handed)}
          </dd>
          <dd className="text-xs text-subtle">
            {number(t.delivered)} ta yetkazildi / {number(t.handed)} ta kuryerga berildi
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Tasdiqlangan summa</dt>
          <dd className="text-xl font-bold tabular-nums">{money(t.confirmed_sum)}</dd>
          <dd className="text-xs text-subtle">{number(t.orders)} ta buyurtma</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Yetkazilgan summa (pul olindi)</dt>
          <dd className="text-xl font-bold tabular-nums">{money(t.delivered_sum)}</dd>
          <dd className="text-xs text-subtle">tasdiqlangandan {pct(t.delivered_sum, t.confirmed_sum)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Natija hali yo‘q</dt>
          <dd className="text-xl font-bold tabular-nums">
            {number(t.in_transit)} yo‘lda · {number(t.not_sent)} yuborilmagan
          </dd>
          <dd className="text-xs text-subtle">qaytdi: {number(t.returned)} ta</dd>
        </div>
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead className="border-b border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 font-semibold">Nomi</th>
              <th className="px-3 py-2 text-right font-semibold">Tasdiqlandi</th>
              <th className="px-3 py-2 text-right font-semibold">Kuryerga berildi</th>
              <th className="px-3 py-2 text-right font-semibold">Yetkazildi</th>
              <th className="px-3 py-2 text-right font-semibold">Qaytdi</th>
              <th className="px-3 py-2 text-right font-semibold">Yo‘lda</th>
              <th className="px-3 py-2 text-right font-semibold">Vykup</th>
              <th className="px-3 py-2 text-right font-semibold">Tasdiqlangan summa</th>
              <th className="px-3 py-2 text-right font-semibold">Yetkazilgan summa</th>
              {pay && <th className="px-3 py-2 text-right font-semibold">Oylik (tasdiqlangan)</th>}
              {pay && <th className="px-4 py-2 text-right font-semibold">Oylik (yetkazilgan)</th>}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={pay ? 11 : 9} className="px-4 py-4 text-center text-subtle">
                  Shu davrda ma’lumot yo‘q
                </td>
              </tr>
            )}
            {rows.map((x) => (
              <Line key={`${x.key ?? ''}-${x.name}`} x={x} pay={pay} />
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot
              className="border-t border-line bg-muted/60 font-semibold"
              data-testid="buyout-total"
              data-handed={t.handed}
              data-delivered={t.delivered}
            >
              <Line x={{ ...foot, name: 'Jami' }} pay={pay} total />
            </tfoot>
          )}
        </table>
      </div>
      {pay && (
        <p className="border-t border-line px-5 py-3 text-xs text-subtle">
          Oylik hozircha tasdiqlangan summadan to‘lanadi. “Oylik (yetkazilgan)” — agar yetkazilgan summadan hisoblansa
          qancha bo‘lishi (taqqoslash uchun). Oylik tanlangan davr uchun hisoblandi.
        </p>
      )}
    </Card>
  );
}

function Line({ x, pay, total }: { x: BuyoutLine; pay: boolean; total?: boolean }) {
  return (
    <tr className={cx(!total && 'border-b border-line last:border-0')} data-handed={total ? undefined : x.handed}>
      <td className="px-4 py-2 font-medium whitespace-nowrap">{x.name}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.orders)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.handed)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.delivered)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.returned)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.in_transit)}</td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums">{pct(x.delivered, x.handed)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(x.confirmed_sum)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(x.delivered_sum)}</td>
      {pay && (
        <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
          {x.pay_confirmed == null ? '' : money(x.pay_confirmed)}
        </td>
      )}
      {pay && (
        <td className="px-4 py-2 text-right whitespace-nowrap tabular-nums">
          {x.pay_delivered == null ? '' : money(x.pay_delivered)}
        </td>
      )}
    </tr>
  );
}
