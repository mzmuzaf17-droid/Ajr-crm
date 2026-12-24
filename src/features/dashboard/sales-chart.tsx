'use client';
import { useState } from 'react';
import { cx } from '@/components/ui';
import { money } from '@/lib/format';
import { chartOf, compact, ticks, type Growth, type Mark, type Period } from './chart';
import type { HomeSummary } from './home';
import { panel, smallItem, smallTrack } from './styles';

const PERIODS: [Period, string][] = [
  ['day', 'Kunlik'],
  ['month', 'Oylik'],
  ['year', 'Yillik'],
];
const NAME: Record<Period, string> = {
  day: 'Bugungi savdo, soat sayin',
  month: 'Shu oy savdosi, kun sayin',
  year: 'Shu yil savdosi, oylar bo‘yicha',
};

/** "Savdo" (U34): orders placed today, this month and this year. The day and the month grow to the right. */
export function SalesChart({ data }: { data: Pick<HomeSummary, 'today' | 'day' | 'month' | 'year'> }) {
  const [period, setPeriod] = useState<Period>('month');
  const c = chartOf(period, data);
  return (
    <section
      data-panel
      data-sales-chart={period}
      aria-labelledby="sales-title"
      className={cx(panel, 'flex min-w-0 flex-col pt-3.5 pr-3.5 pb-2.5 pl-4 @min-[640px]:pr-5 @min-[640px]:pl-6')}
    >
      <div className="mb-1.5 flex items-center gap-3">
        <h2 id="sales-title" className="text-[15px] leading-5 font-semibold">
          Savdo
        </h2>
        <div role="group" aria-label="Savdo davri" className={cx(smallTrack, 'ml-auto')}>
          {PERIODS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
              className={smallItem(period === key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-3.5">
        <span data-chart-total className="text-[26px] leading-[34px] font-semibold whitespace-nowrap tabular-nums">
          {money(c.total)}
        </span>
        {c.growth && <GrowthLine g={c.growth} />}
      </div>
      <Plot key={period} period={period} marks={c.marks} labels={c.labels} />
      <table className="sr-only">
        <caption>{NAME[period]}</caption>
        <tbody>
          {c.marks.map((m) => (
            <tr key={m.tip}>
              <th scope="row">{m.tip}</th>
              <td>{money(m.sum)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function GrowthLine({ g }: { g: Growth }) {
  return (
    <span data-chart-growth className="text-[13px]">
      {g.up === null ? (
        <span className="text-subtle">{g.value}</span>
      ) : (
        <span className={cx('font-semibold whitespace-nowrap', g.up && 'text-success-strong')}>
          <span aria-hidden>{g.up ? '↑' : '↓'} </span>
          {g.value}
        </span>
      )}{' '}
      <span className="text-subtle">{g.than}</span>
    </span>
  );
}

function Plot({
  period,
  marks,
  labels,
}: {
  period: Period;
  marks: Mark[];
  labels: { x: number; text: string }[];
}) {
  const levels = ticks(Math.max(...marks.map((m) => m.sum)));
  const top = levels.at(-1)!;
  const h = (sum: number) => (100 * sum) / top;
  const bars = period === 'year';
  // A single moment (the 1st, or midnight) still rises from the left edge.
  const line = marks.length === 1 ? [{ x: 0, sum: 0 }, marks[0]!] : marks;
  const points = line.map((m) => `${m.x.toFixed(2)},${(100 - h(m.sum)).toFixed(2)}`).join(' ');
  const last = marks.at(-1)!;
  // The place under the pointer: half way to the neighbour on both sides.
  const edges = marks.map((m, i) => {
    const prev = marks[i - 1]?.x;
    const next = marks[i + 1]?.x;
    if (bars) return [m.x - 100 / 24, m.x + 100 / 24] as const;
    return [prev === undefined ? 0 : (prev + m.x) / 2, next === undefined ? 100 : (m.x + next) / 2] as const;
  });
  return (
    <div aria-hidden className="flex min-h-0 flex-1 flex-col">
      <div className="relative mt-3 ml-[50px] h-[180px] flex-none @min-[900px]:h-auto @min-[900px]:min-h-[120px] @min-[900px]:flex-1">
        {levels.map((v) => (
          <div key={v} className="absolute inset-x-0 border-t border-line" style={{ bottom: `${h(v)}%` }}>
            <span className="absolute -top-[9px] -left-[50px] text-xs leading-[18px] whitespace-nowrap text-subtle tabular-nums">
              {compact(v)}
            </span>
          </div>
        ))}
        {bars ? (
          marks.map((m, i) => (
            <div
              key={m.tip}
              data-bar
              className="ajr-bar-grow absolute bottom-0 rounded-t-md"
              style={{
                left: `${m.x - 100 / 24 + 1.2}%`,
                width: `${100 / 12 - 2.4}%`,
                height: `${h(m.sum)}%`,
                background: i === marks.length - 1 ? 'var(--chart-main)' : 'var(--chart-soft)',
              }}
            />
          ))
        ) : (
          <>
            <svg
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="ajr-line-grow absolute inset-0 size-full overflow-visible"
            >
              <polygon points={`0,100 ${points} 100,100`} fill="var(--chart-main)" fillOpacity="var(--chart-fill)" />
              <polyline
                points={points}
                fill="none"
                stroke="var(--chart-main)"
                strokeWidth="3"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <Dot x={100} y={h(last.sum)} />
          </>
        )}
        {marks.map((m, i) => {
          const [from, to] = edges[i]!;
          const at = (100 * (m.x - from)) / (to - from);
          return (
            <div
              key={m.tip}
              data-hit
              className="group absolute inset-y-0"
              style={{ left: `${from}%`, width: `${to - from}%` }}
            >
              {!bars && (
                <span className="invisible group-hover:visible">
                  <Dot x={at} y={h(m.sum)} />
                </span>
              )}
              {/* Near an edge of the plot the note opens inwards, so it is never cut. */}
              <span
                data-tip
                className={cx(
                  'pointer-events-none invisible absolute z-[3] rounded-[10px] bg-fg px-2.5 py-1.5 text-center text-[12.5px] leading-[17px] whitespace-nowrap text-n-strip group-hover:visible',
                  m.x > 85 ? '-translate-x-[85%]' : m.x < 12 ? '-translate-x-[15%]' : '-translate-x-1/2',
                )}
                style={{ left: `${at}%`, bottom: `calc(${Math.min(h(m.sum), 72)}% + 12px)` }}
              >
                {m.tip}
                <br />
                <b>{money(m.sum)}</b>
              </span>
            </div>
          );
        })}
      </div>
      <div className="relative ml-[50px] h-6 text-xs leading-6 text-subtle tabular-nums">
        {labels.map((l) => (
          <span
            key={l.text}
            className={cx('absolute whitespace-nowrap', l.x > 96 ? '-translate-x-full' : '-translate-x-1/2')}
            style={{ left: `${l.x}%` }}
          >
            {l.text}
          </span>
        ))}
      </div>
    </div>
  );
}

function Dot({ x, y }: { x: number; y: number }) {
  return (
    <span
      className="absolute -mb-[5px] -ml-[5px] size-2.5 rounded-full shadow-[0_0_0_2px_var(--n-strip)]"
      style={{ left: `${x}%`, bottom: `${y}%`, background: 'var(--chart-main)' }}
    />
  );
}
