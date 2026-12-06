import { money, number } from '@/lib/format';
import type { MonthlyDashboard } from './monthly';

type Point = { x: number; y: number };
const W = 660,
  H = 165,
  INSET = 7;
const LABELS = 4;

function curve(points: Point[]) {
  const first = points[0];
  if (!first) return '';
  return points.slice(1).reduce((path, p, i) => {
    const prev = points[i]!;
    const mid = (p.x + prev.x) / 2;
    return `${path} C ${mid} ${prev.y} ${mid} ${p.y} ${p.x} ${p.y}`;
  }, `M ${first.x} ${first.y}`);
}

function chartMax(peak: number) {
  const rough = Math.max(1, peak / LABELS);
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].find((f) => f * base >= rough)! * base;
  return step * LABELS;
}

function compact(n: number) {
  if (n >= 1e9) return `${Number((n / 1e9).toFixed(1))} mlrd`;
  if (n >= 1e6) return `${Number((n / 1e6).toFixed(1))} mln`;
  if (n >= 1e3) return `${Number((n / 1e3).toFixed(1))} ming`;
  return number(n);
}

export function SalesTrend({
  days,
  month,
  deliveryAvailable,
}: {
  days: MonthlyDashboard['daily'];
  month: string;
  deliveryAvailable: boolean;
}) {
  const ceiling = chartMax(Math.max(0, ...days.map((day) => day.placed_sum)));
  const y = (n: number) => H - INSET - ((H - INSET * 2) * n) / ceiling;
  const x = (i: number) => (days.length < 2 ? W / 2 : INSET + (i * (W - INSET * 2)) / (days.length - 1));
  const placed = days.map((d, i) => ({ x: x(i), y: y(d.placed_sum) }));
  const kept = deliveryAvailable ? days.map((d, i) => ({ x: x(i), y: y(d.delivered_sum ?? 0) })) : [];
  const a = placed[0],
    b = placed.at(-1);
  const placedLine = curve(placed);
  const fill = a && b && placed.length > 1 ? `${placedLine} L ${b.x} ${y(0)} L ${a.x} ${y(0)} Z` : '';
  const show = [
    ...new Set(
      Array.from({ length: Math.min(7, days.length) }, (_, i) => {
        const span = Math.min(7, days.length) - 1;
        return span > 0 ? Math.round((i * (days.length - 1)) / span) : 0;
      }),
    ),
  ];
  return (
    <section className="ajr-dashboard-panel min-w-0 p-4" aria-labelledby="daily-orders-title">
      <div className="flex flex-wrap items-baseline justify-between gap-1">
        <div>
          <h2 id="daily-orders-title" className="text-base font-bold">
            Kunlik buyurtmalar summasi
          </h2>
          <p className="mt-0.5 text-xs text-subtle">Buyurtma chiqarilgan sana bo‘yicha</p>
        </div>
        <span className="text-xs text-subtle">{month} · so‘m</span>
      </div>
      <div className="my-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium text-subtle">
        <span className="flex items-center gap-1.5">
          <i className="block h-0.5 w-4 rounded bg-[var(--ajr-chart-placed,#1b49d0)]" aria-hidden />
          Chiqarilgan
        </span>
        {deliveryAvailable && (
          <span className="flex items-center gap-1.5">
            <i className="block h-0.5 w-4 rounded bg-[var(--ajr-chart-kept,#087c68)]" aria-hidden />
            Olib qolgan
          </span>
        )}
      </div>
      <div aria-hidden className="grid grid-cols-[2.9rem_minmax(0,1fr)] gap-x-1.5">
        <div className="ajr-sales-plot relative h-36 text-right text-[10px] tabular-nums text-subtle sm:h-40">
          {Array.from({ length: LABELS + 1 }, (_, i) => {
            const label = (ceiling * (LABELS - i)) / LABELS;
            return (
              <span key={i} className="absolute right-0 -translate-y-1/2" style={{ top: `${(100 * y(label)) / H}%` }}>
                {compact(label)}
              </span>
            );
          })}
        </div>
        <div className="min-w-0">
          <svg
            aria-hidden="true"
            data-dashboard-trend
            className="ajr-sales-plot h-36 w-full overflow-visible sm:h-40"
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="ajr-sales-area" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor="var(--ajr-chart-placed, #2452d7)" stopOpacity=".18" />
                <stop offset="100%" stopColor="var(--ajr-chart-placed, #2452d7)" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {Array.from({ length: LABELS + 1 }, (_, i) => {
              const yy = y((ceiling * i) / LABELS);
              return (
                <line
                  key={i}
                  x1="0"
                  x2={W}
                  y1={yy}
                  y2={yy}
                  stroke="var(--ajr-chart-grid, #dee6f2)"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {fill && <path className="ajr-sales-fill" d={fill} fill="url(#ajr-sales-area)" />}
            {placed.length > 1 && (
              <path
                data-trend-series="placed"
                className="ajr-sales-line"
                d={placedLine}
                fill="none"
                stroke="var(--ajr-chart-placed, #1b49d0)"
                strokeWidth="2.5"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                pathLength="1"
              />
            )}
            {kept.length > 1 && (
              <path
                data-trend-series="kept"
                className="ajr-sales-line ajr-sales-line-kept"
                d={curve(kept)}
                fill="none"
                stroke="var(--ajr-chart-kept, #087c68)"
                strokeWidth="2.25"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                pathLength="1"
              />
            )}
            {placed.map((point, i) => (
              <circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={days.length > 12 ? 2.5 : 3.7}
                fill="var(--card, #fff)"
                stroke="var(--ajr-chart-placed, #1b49d0)"
                strokeWidth="1.7"
                vectorEffect="non-scaling-stroke"
              >
                <title>
                  {Number(days[i]!.day.slice(8))}-{month.toLowerCase()}: {money(days[i]!.placed_sum)}
                </title>
              </circle>
            ))}
            {kept.map((point, i) => (
              <circle
                key={i}
                cx={point.x}
                cy={point.y}
                r={days.length > 12 ? 2 : 3}
                fill="var(--card, #fff)"
                stroke="var(--ajr-chart-kept, #087c68)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              >
                <title>
                  {Number(days[i]!.day.slice(8))}-{month.toLowerCase()}, olib qolgan: {money(days[i]!.delivered_sum)}
                </title>
              </circle>
            ))}
          </svg>
          <div className="relative mt-1 h-4 text-[10px] tabular-nums text-subtle">
            {show.map((i) => (
              <span key={i} className="absolute -translate-x-1/2" style={{ left: `${(100 * x(i)) / W}%` }}>
                {Number(days[i]!.day.slice(8))}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="mt-1 text-xs text-subtle">
        <summary className="cursor-pointer py-1 font-semibold text-primary">Kunlik raqamlar</summary>
        <div className="overflow-x-auto">
          <table className="w-full text-left tabular-nums">
            <thead>
              <tr>
                <th scope="col">Sana</th>
                <th scope="col">Buyurtmalar</th>
                <th scope="col">Chiqarilgan summa</th>
                {deliveryAvailable && <th scope="col">Olib qolgan summa</th>}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.day} data-day-placed={day.placed_sum} data-day-kept={day.delivered_sum ?? undefined}>
                  <td>
                    {Number(day.day.slice(8))}-{month.toLowerCase()}
                  </td>
                  <td>{number(day.orders)}</td>
                  <td>{money(day.placed_sum)}</td>
                  {deliveryAvailable && <td>{money(day.delivered_sum)}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
