import { Card, cx } from '@/components/ui';
import { money, number, pct } from '@/lib/format';
import { CutNav } from './cut-nav';

/** One line of public.repeat_report() (B2.2, docs/loyiha.md 17). */
export interface RepeatLine {
  key?: string | null;
  name: string;
  buyers: number;
  repeat_buyers: number;
  orders: number;
  repeat_orders: number;
  sum: number;
  repeat_sum: number;
  ltv_avg: number;
}
export interface RepeatReport {
  totals: RepeatLine;
  by_operator: RepeatLine[];
  by_product: RepeatLine[];
  by_source: RepeatLine[];
  by_region: RepeatLine[];
}

export const REPEAT_CUTS = [
  ['operator', 'Operator'],
  ['mahsulot', 'Mahsulot'],
  ['manba', 'Manba'],
  ['viloyat', 'Viloyat'],
] as const;
export type RepeatCut = (typeof REPEAT_CUTS)[number][0];

const ROWS: Record<RepeatCut, keyof Omit<RepeatReport, 'totals'>> = {
  operator: 'by_operator',
  mahsulot: 'by_product',
  manba: 'by_source',
  viloyat: 'by_region',
};

/** Customers who received (paid for) an order in the period: how many had bought before, and their LTV. */
export function Repeat({ r, cut, hrefFor }: { r: RepeatReport; cut: RepeatCut; hrefFor: (cut: RepeatCut) => string }) {
  const t = r.totals;
  const rows = r[ROWS[cut]];
  return (
    <Card aria-labelledby="repeat-title" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <h2 id="repeat-title" className="text-[15px] font-bold">
            Qayta xarid va LTV
          </h2>
          <p className="text-xs text-subtle">
            Shu davrda buyurtmasi yetkazilgan (pul olingan) mijozlar. Qayta xarid = oldin ham olganlar ÷ hamma xaridor
          </p>
        </div>
        <CutNav cuts={REPEAT_CUTS} cut={cut} hrefFor={hrefFor} />
      </div>

      <dl className="grid grid-cols-2 gap-px border-y border-line bg-line lg:grid-cols-4 [&>div]:bg-card [&>div]:px-5 [&>div]:py-3">
        <div>
          <dt className="text-xs font-semibold text-subtle">Qayta xarid</dt>
          <dd className="text-2xl font-bold tabular-nums" data-testid="repeat-kpi">
            {pct(t.repeat_buyers, t.buyers)}
          </dd>
          <dd className="text-xs text-subtle">
            {number(t.repeat_buyers)} ta oldin ham olgan / {number(t.buyers)} ta xaridor
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Bitta mijoz jami to‘lagan (LTV, o‘rtacha)</dt>
          <dd className="text-xl font-bold tabular-nums">{t.buyers ? money(t.ltv_avg) : '—'}</dd>
          <dd className="text-xs text-subtle">hamma vaqtdagi xaridlari bilan</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Qayta xarid summasi</dt>
          <dd className="text-xl font-bold tabular-nums">{money(t.repeat_sum)}</dd>
          <dd className="text-xs text-subtle">yetkazilgan summadan {pct(t.repeat_sum, t.sum)}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-subtle">Yetkazilgan buyurtmalar</dt>
          <dd className="text-xl font-bold tabular-nums">{number(t.orders)} ta</dd>
          <dd className="text-xs text-subtle">shundan {number(t.repeat_orders)} tasi qayta xarid</dd>
        </div>
      </dl>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="border-b border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 font-semibold">Nomi</th>
              <th className="px-3 py-2 text-right font-semibold">Xaridorlar</th>
              <th className="px-3 py-2 text-right font-semibold">Oldin ham olgan</th>
              <th className="px-3 py-2 text-right font-semibold">Qayta xarid</th>
              <th className="px-3 py-2 text-right font-semibold">Yetkazilgan summa</th>
              <th className="px-3 py-2 text-right font-semibold">Qayta xarid summasi</th>
              <th className="px-4 py-2 text-right font-semibold">LTV (o‘rtacha)</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-4 text-center text-subtle">
                  Shu davrda yetkazilgan buyurtma yo‘q
                </td>
              </tr>
            )}
            {rows.map((x) => (
              <Line key={`${x.key ?? ''}-${x.name}`} x={x} />
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot
              className="border-t border-line bg-muted/60 font-semibold"
              data-testid="repeat-total"
              data-buyers={t.buyers}
              data-repeat={t.repeat_buyers}
              data-sum={t.sum}
            >
              <Line x={t} total />
            </tfoot>
          )}
        </table>
      </div>
      <p className="border-t border-line px-5 py-3 text-xs text-subtle">
        Bitta mijoz ikki qatorda bo‘lishi mumkin (masalan, ikki xil mahsulot olgan bo‘lsa), “Jami”da u bir marta
        sanaladi.
      </p>
    </Card>
  );
}

function Line({ x, total }: { x: RepeatLine; total?: boolean }) {
  return (
    <tr className={cx(!total && 'border-b border-line last:border-0')} data-sum={total ? undefined : x.sum}>
      <td className="px-4 py-2 font-medium whitespace-nowrap">{x.name}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.buyers)}</td>
      <td className="px-3 py-2 text-right tabular-nums">{number(x.repeat_buyers)}</td>
      <td className="px-3 py-2 text-right font-semibold tabular-nums">{pct(x.repeat_buyers, x.buyers)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(x.sum)}</td>
      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(x.repeat_sum)}</td>
      <td className="px-4 py-2 text-right whitespace-nowrap tabular-nums">{money(x.ltv_avg)}</td>
    </tr>
  );
}
