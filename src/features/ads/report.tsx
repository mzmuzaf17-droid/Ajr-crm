import { Card, Kpi, cx } from '@/components/ui';
import { money, number } from '@/lib/format';

/** One line of public.ad_report() (B4.1, docs/loyiha.md 17). A price is null when there is nothing to divide by. */
export interface AdLine {
  key: string | null;
  name: string;
  spend: number;
  spend_days: number;
  leads: number;
  confirmed: number;
  delivered: number;
  delivered_sum: number;
  waiting: number;
  cost_lead: number | null;
  cost_confirmed: number | null;
  cost_delivered: number | null;
  romi: number | null;
}
export interface AdReport {
  days: number;
  rows: AdLine[];
  paid: AdLine;
  all: AdLine;
}

const price = (n: number | null) => (n == null ? '—' : money(n));
const romi = (n: number | null) => (n == null ? '—' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${number(Math.abs(n))}%`);

export function AdKpis({ r }: { r: AdReport }) {
  const t = r.paid;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5 [&>*]:min-w-0" data-testid="ad-kpis">
      <Kpi label="Reklama xarajati" value={money(t.spend)} />
      <Kpi label="1 ta lid narxi" value={price(t.cost_lead)} hint={`${number(t.leads)} ta lid`} />
      <Kpi label="1 ta zakaz narxi" value={price(t.cost_confirmed)} hint={`${number(t.confirmed)} ta tasdiqlangan`} />
      <Kpi
        label="1 ta yetkazilgan zakaz narxi"
        value={price(t.cost_delivered)}
        hint={`${number(t.delivered)} ta yetkazildi, ${number(t.waiting)} ta kutilmoqda`}
      />
      <Kpi
        label="ROMI"
        value={romi(t.romi)}
        tone={t.romi != null && t.romi < 0 ? 'danger' : undefined}
        hint={`yetkazilgan: ${money(t.delivered_sum)}`}
      />
    </div>
  );
}

/** Leads of the period by source: what they cost and what they brought. */
export function AdTable({ r }: { r: AdReport }) {
  const paid = r.rows.filter((x) => x.spend > 0);
  const free = r.rows.filter((x) => x.spend === 0);
  return (
    <Card aria-labelledby="ad-title" className="overflow-hidden">
      <div className="px-5 pt-4 pb-2">
        <h2 id="ad-title" className="text-[15px] font-bold">
          Manbalar bo‘yicha
        </h2>
        <p className="text-xs text-subtle">
          Shu davrda kelgan lidlar va ularning bugungi natijasi. ROMI = (yetkazilgan summa − xarajat) ÷ xarajat;
          mahsulot tannarxi hisobga olinmagan
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 align-bottom font-semibold">Manba</th>
              {[
                'Xarajat',
                'Yozilgan kun',
                'Lid',
                'Lid narxi',
                'Zakaz',
                'Zakaz narxi',
                'Yetkazildi',
                'Yetkazilgan zakaz narxi',
                'Yetkazilgan summa',
                'ROMI',
              ].map((h) => (
                <th key={h} className="px-2 py-2 text-right align-bottom font-semibold last:pr-4">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {r.rows.length === 0 && (
              <tr>
                <td colSpan={11} className="px-4 py-4 text-center text-subtle">
                  Shu davrda lid ham, xarajat ham yo‘q
                </td>
              </tr>
            )}
            {paid.map((x) => (
              <Line key={x.key} x={x} days={r.days} />
            ))}
            {paid.length > 0 && <Line x={r.paid} total />}
            {free.map((x) => (
              <Line key={x.key} x={x} days={r.days} />
            ))}
          </tbody>
          {free.length > 0 && (
            <tfoot>
              <Line x={r.all} total />
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

function Line({ x, days, total }: { x: AdLine; days?: number; total?: boolean }) {
  const cell = 'px-2 py-2 text-right whitespace-nowrap tabular-nums';
  const free = x.spend === 0;
  // "Hamma manbalar" mixes paid and free leads: a price per lead of it would be too low, so none is shown.
  const costs = !total || x.name === 'Reklama jami';
  const missing = days != null && x.spend_days > 0 && x.spend_days < days;
  return (
    <tr
      data-ad-line={x.name}
      className={cx('border-b border-line', total && 'bg-muted/60 font-semibold', free && !total && 'text-subtle')}
    >
      <th scope="row" className={cx('px-4 py-2 text-left whitespace-nowrap', !total && 'font-medium')}>
        {x.name}
      </th>
      <td className={cell}>{free && !x.spend_days ? 'yozilmagan' : money(x.spend)}</td>
      <td className={cx(cell, missing && 'font-semibold text-warning-strong')}>
        {total || !x.spend_days ? '' : `${x.spend_days} / ${days}`}
      </td>
      <td className={cell}>{number(x.leads)}</td>
      <td className={cell}>{costs ? price(x.cost_lead) : ''}</td>
      <td className={cell}>{number(x.confirmed)}</td>
      <td className={cell}>{costs ? price(x.cost_confirmed) : ''}</td>
      <td className={cell}>{number(x.delivered)}</td>
      <td className={cx(cell, 'font-semibold')}>{costs ? price(x.cost_delivered) : ''}</td>
      <td className={cell}>{money(x.delivered_sum)}</td>
      <td
        className={cx(
          cell,
          'pr-4 font-semibold',
          costs && x.romi != null && (x.romi < 0 ? 'text-danger' : 'text-success'),
        )}
      >
        {costs ? romi(x.romi) : ''}
      </td>
    </tr>
  );
}
