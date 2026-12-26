'use client';
import { useState, type CSSProperties, type PointerEvent } from 'react';
import { cx } from '@/components/ui';
import { money } from '@/lib/format';
import { chartOf, compact, type Chart, type Data, type Growth, type Mark, type Period } from './chart';
import { curve } from './curve';
import { panel, smallItem, smallTrack } from './styles';

const PERIODS: [Period, string][] = [
  ['day', 'Kunlik'],
  ['month', 'Oylik'],
  ['year', 'Yillik'],
];

/**
 * "Savdo" (U39): orders placed today by the hour, this month by the day, this year by the month. Every point stands
 * by itself (nothing is added up), with the period before as a quiet line behind.
 */
export function SalesChart({ data }: { data: Data }) {
  const [period, setPeriod] = useState<Period>('month');
  const c = chartOf(period, data);
  return (
    <section
      data-panel
      data-sales-chart={period}
      aria-labelledby="sales-title"
      className={cx(panel, '@container h-[340px] min-w-0 @min-[900px]:h-auto')}
    >
      <div className="relative flex h-full flex-col px-3.5 pt-3 @min-[500px]:px-6 @min-[500px]:pt-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center @min-[500px]:items-start">
          <h2 id="sales-title" className="text-[15px] leading-5 font-semibold">
            <span className="@max-[500px]:hidden">{c.title}</span>
            <span className="@min-[500px]:hidden">Savdo</span>
          </h2>
          <div
            role="group"
            aria-label="Savdo davri"
            className={cx(smallTrack, '@min-[500px]:row-span-2 @min-[500px]:-mr-1')}
          >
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
          <div className="mt-1 flex flex-wrap items-baseline gap-x-3 @max-[500px]:col-span-2">
            <span
              data-chart-total
              className="text-[26px] leading-[34px] font-semibold tracking-[-0.01em] whitespace-nowrap @min-[500px]:text-[28px] @min-[500px]:leading-10 @min-[800px]:text-[30px]"
            >
              {money(c.total)}
            </span>
            {c.growth && <GrowthLine g={c.growth} />}
          </div>
          {c.names && (
            <ul
              aria-hidden
              className="mt-1 flex h-5 items-center gap-[18px] text-[13px] whitespace-nowrap text-subtle @max-[500px]:col-span-2 @min-[500px]:absolute @min-[500px]:top-[84px] @min-[500px]:right-6 @min-[800px]:top-[68px]"
            >
              {c.names.map((name, i) => (
                <li key={name} className="flex items-center gap-2">
                  <span
                    className="w-[18px] rounded-[2px]"
                    style={{ height: i ? 2 : 3, background: i ? 'var(--chart-prev)' : 'var(--chart-main)' }}
                  />
                  {name}
                </li>
              ))}
            </ul>
          )}
        </div>
        <Plot key={period} period={period} c={c} />
        <div className="sr-only">
          <table>
            <caption>{c.title}</caption>
            <tbody>
              {c.marks.map((m) => (
                <tr key={m.tip.head}>
                  <th scope="row">{m.tip.head}</th>
                  <td>{[money(m.sum), ...m.tip.lines].join(', ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function GrowthLine({ g }: { g: Growth }) {
  return (
    <span data-chart-growth className="text-[13px] leading-[18px]">
      {g.up === null ? (
        <span className="text-subtle">{g.value}</span>
      ) : (
        <b className={cx('whitespace-nowrap', g.up && 'text-success-strong')}>
          <span aria-hidden>{g.up ? '↑' : '↓'} </span>
          {g.value}
        </b>
      )}{' '}
      <span className="text-subtle">{g.than}</span>
    </span>
  );
}

function Plot({ period, c }: { period: Period; c: Chart }) {
  // A finger has no "over": a tap on the plot opens the note of the nearest point, a second tap closes it.
  const [picked, setPicked] = useState<number | null>(null);
  const { marks, old, labels, levels } = c;
  const top = levels.at(-1)!;
  const h = (sum: number) => (100 * sum) / top;
  const bars = period === 'year';
  const line = curve(marks.map((m) => [m.x, 100 - h(m.sum)]));
  const last = marks.at(-1)!;
  const half = (labels[1]!.x - labels[0]!.x) / 2;
  const names = levels.map(compact);
  const room = Math.max(46, Math.max(...names.map((n) => n.length)) * 6.6 + 12);
  const tap = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'touch') return;
    const r = e.currentTarget.getBoundingClientRect();
    const x = (100 * (e.clientX - r.left)) / r.width;
    const near = marks.reduce((best, m, i) => (Math.abs(m.x - x) < Math.abs(marks[best]!.x - x) ? i : best), 0);
    setPicked(picked === near ? null : near);
  };
  return (
    <div
      aria-hidden
      className="relative mt-[18px] mr-2.5 mb-[30px] min-h-0 flex-1 @min-[500px]:mt-9 @min-[500px]:mr-0.5"
      style={{ marginLeft: room }}
    >
      {levels.map((v, i) => (
        <div
          key={v}
          className="absolute inset-x-0 border-t"
          style={{ bottom: `${h(v)}%`, borderColor: v ? 'var(--chart-grid)' : 'var(--chart-base)' }}
        >
          <span
            className="absolute -top-[9px] text-xs leading-[18px] whitespace-nowrap text-subtle tabular-nums"
            style={{ left: -room }}
          >
            {names[i]}
          </span>
        </div>
      ))}
      <div className="ajr-plot absolute inset-0" onPointerUp={tap}>
        {bars ? (
          marks.map((m, i) => (
            <span
              key={m.tip.head}
              data-bar
              className={cx(
                'ajr-bar-grow absolute bottom-0 -translate-x-1/2',
                m.sum ? 'rounded-t-[7px]' : 'rounded-t-[2px]',
              )}
              style={{
                left: `${m.x}%`,
                width: 'min(28px, 5%)',
                height: m.sum ? `max(4px, ${h(m.sum)}%)` : 4,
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
              <defs>
                <linearGradient id="wave" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0" stopColor="var(--chart-main)" stopOpacity="var(--wave-fill)" />
                  <stop offset="1" stopColor="var(--chart-main)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <path
                data-old
                d={curve(old.map((m) => [m.x, 100 - h(m.sum)]))}
                fill="none"
                stroke="var(--chart-prev)"
                strokeWidth="1.5"
                vectorEffect="non-scaling-stroke"
              />
              {line && <path d={`${line} L${last.x},100 L0,100 Z`} fill="url(#wave)" />}
              <path
                d={line}
                fill="none"
                stroke="var(--chart-main)"
                strokeWidth="2.5"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <Dot x={last.x} y={h(last.sum)} />
          </>
        )}
        {marks.map((m, i) => (
          // The note is placed against the whole plot, so only the hit area inside this group has a place of its own.
          <div key={m.tip.head} className="group/hit">
            <div data-hit className="absolute inset-y-0" style={{ left: `${m.x - half}%`, width: `${2 * half}%` }} />
            <div
              className={cx(
                'pointer-events-none invisible group-hover/hit:visible',
                picked === i && 'visible!',
                // A wide screen shows today at rest, until the pointer comes to another day.
                !bars && i === marks.length - 1 && picked === null && 'ajr-rest',
              )}
            >
              {!bars && (
                <>
                  <span
                    className="absolute inset-y-0 w-px opacity-35"
                    style={{ left: `${m.x}%`, background: 'var(--chart-main)' }}
                  />
                  <Dot x={m.x} y={h(m.sum)} />
                </>
              )}
              <Note m={m} />
            </div>
          </div>
        ))}
      </div>
      {labels.map((l, i) => (
        <span
          key={i}
          className={cx(
            'absolute top-[calc(100%+7px)] -translate-x-1/2 text-xs leading-5 whitespace-nowrap',
            l.now
              ? 'rounded-[10px] bg-primary-soft px-2 font-semibold text-primary-strong'
              : [
                  'text-subtle',
                  !l.on[0] && '@max-[500px]:hidden',
                  !l.on[1] && '@min-[500px]:@max-[800px]:hidden',
                  !l.on[2] && '@min-[800px]:hidden',
                ]
                  .filter(Boolean)
                  .join(' '),
          )}
          style={{ left: `${l.x}%` }}
        >
          {l.text}
        </span>
      ))}
    </div>
  );
}

function Dot({ x, y }: { x: number; y: number }) {
  return (
    <span
      className="absolute -mb-1.5 -ml-1.5 size-3 rounded-full border-2 border-n-strip"
      style={{ left: `${x}%`, bottom: `${y}%`, background: 'var(--chart-main)' }}
    />
  );
}

/** The day, its sum, how the orders went, the same day of last month. `.ajr-tip` in globals.css keeps it on the card. */
function Note({ m }: { m: Mark }) {
  return (
    <span
      data-tip
      data-end={m.x > 84 ? 'edge' : m.x > 66 ? 'near' : undefined}
      style={{ '--x': `${m.x}%` } as CSSProperties}
      className="ajr-tip absolute -top-1.5 z-10 rounded-xl bg-fg px-[13px] py-[9px] text-[13px] leading-[19px] whitespace-nowrap text-n-strip shadow-[0_10px_24px_rgb(10_16_40/0.24)]"
    >
      <span className="block text-[var(--tip-sub)]">{m.tip.head}</span>
      <b className="block text-base leading-[23px]">{money(m.sum)}</b>
      {m.tip.lines.map((t) => (
        <span key={t} className="block text-[var(--tip-sub)]">
          {t}
        </span>
      ))}
    </span>
  );
}
