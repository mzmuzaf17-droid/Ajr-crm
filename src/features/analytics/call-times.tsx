import Link from 'next/link';
import { Card, CardTitle, cx } from '@/components/ui';

export interface CallCell {
  dow: number;
  hour: number;
  calls: number;
  picked: number;
  sold: number;
}

const DAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const MIN_CALLS = 3;

interface Tally {
  calls: number;
  picked: number;
  sold: number;
}
const pctOf = (r: number) => `${Math.round(r * 100)}%`;
const span = (h: number) => `${String(h).padStart(2, '0')}:00–${String(h + 1).padStart(2, '0')}:00`;

/** The three hours (or weekdays) with the best share; those with only a few calls say nothing yet. */
function best(cells: CallCell[], key: 'hour' | 'dow', rate: (c: Tally) => number) {
  const m = new Map<number, Tally>();
  for (const c of cells) {
    const g = m.get(c[key]) ?? { calls: 0, picked: 0, sold: 0 };
    g.calls += c.calls;
    g.picked += c.picked;
    g.sold += c.sold;
    m.set(c[key], g);
  }
  return [...m.entries()]
    .filter(([, g]) => g.calls >= MIN_CALLS * 2)
    .map(([k, g]) => ({ k, ...g, r: rate(g) }))
    .sort((a, b) => b.r - a.r)
    .slice(0, 3);
}

/** When customers pick up the phone: three hours, nothing else (U41). */
export function BestHours({ cells }: { cells: CallCell[] }) {
  // Only working hours (09:00–21:00): a few answered calls at dawn are not advice.
  const rows = best(
    cells.filter((c) => c.hour >= 9 && c.hour < 21),
    'hour',
    (c) => c.picked / c.calls,
  );
  return (
    <Card>
      <CardTitle>
        Qachon qo‘ng‘iroq qilgan yaxshi <span className="text-xs font-medium text-subtle">· so‘nggi 90 kun</span>
      </CardTitle>
      {rows.length === 0 ? (
        <p className="px-5 pb-5 text-sm text-subtle">
          Qo‘ng‘iroqlar hali kam. Ko‘paygach, eng yaxshi soatlar shu yerda chiqadi.
        </p>
      ) : (
        <ol className="grid gap-2.5 px-5 pb-5 sm:grid-cols-3">
          {rows.map((x) => (
            <li key={x.k} className="rounded-xl bg-muted px-4 py-3">
              <div className="text-lg font-bold tabular-nums">{span(x.k)}</div>
              <div className="text-sm text-subtle">100 tadan {Math.round(x.r * 100)} tasi ko‘taradi</div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

/** Heatmap weekday × hour: share of calls answered (or that ended in a sale). One hue, light → dark. */
export function CallTimes({
  cells,
  metric,
  hrefFor,
}: {
  cells: CallCell[];
  metric: 'kotarish' | 'sotuv';
  hrefFor: (m: string) => string;
}) {
  const rate = (c: { calls: number; picked: number; sold: number }) =>
    (metric === 'sotuv' ? c.sold : c.picked) / c.calls;
  const byKey = new Map(cells.map((c) => [`${c.dow}-${c.hour}`, c]));
  const used = cells.map((c) => c.hour);
  const from = Math.min(9, ...used);
  const to = Math.max(20, ...used);
  const hours = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const ok = cells.filter((c) => c.calls >= MIN_CALLS);
  const max = Math.max(0.01, ...ok.map(rate));

  const bestHours = best(cells, 'hour', rate);
  const bestDays = best(cells, 'dow', rate);
  const word = metric === 'sotuv' ? 'zakaz' : 'ko‘tardi';

  return (
    <Card className="lg:col-span-3">
      <CardTitle
        action={
          <span
            className="flex rounded-lg border border-line p-0.5 text-xs font-semibold"
            role="group"
            aria-label="Ko‘rsatkich"
          >
            {(
              [
                ['kotarish', 'Ko‘tarish %'],
                ['sotuv', 'Sotuv %'],
              ] as const
            ).map(([k, label]) => (
              <Link
                key={k}
                href={hrefFor(k)}
                scroll={false}
                aria-current={metric === k ? 'true' : undefined}
                className={cx(
                  'rounded-md px-2.5 py-1',
                  metric === k ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
                )}
              >
                {label}
              </Link>
            ))}
          </span>
        }
      >
        Eng yaxshi qo‘ng‘iroq vaqti <span className="text-xs font-medium text-subtle">· so‘nggi 90 kun</span>
      </CardTitle>
      <div className="flex flex-col gap-4 px-5 pb-5">
        {cells.length === 0 ? (
          <p className="text-sm text-subtle">
            Hali qo‘ng‘iroqlar yo‘q — etap o‘zgarishlari yig‘ilgach shu yerda ko‘rinadi.
          </p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Best
                title="Eng yaxshi soatlar"
                rows={bestHours.map((b) => ({
                  label: span(b.k),
                  r: b.r,
                  calls: b.calls,
                }))}
                fmt={pctOf}
                word={word}
              />
              <Best
                title="Eng yaxshi kunlar"
                rows={bestDays.map((b) => ({ label: DAYS[b.k - 1]!, r: b.r, calls: b.calls }))}
                fmt={pctOf}
                word={word}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] table-fixed border-separate border-spacing-[2px] text-xs">
                <caption className="sr-only">
                  Hafta kuni va soat bo‘yicha: qo‘ng‘iroqlar va {metric === 'sotuv' ? 'zakaz' : 'ko‘tarish'} foizi
                </caption>
                <thead>
                  <tr>
                    <th scope="col" className="w-8" />
                    {hours.map((h) => (
                      <th key={h} scope="col" className="pb-1 font-medium text-subtle">
                        {String(h).padStart(2, '0')}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {DAYS.map((d, i) => (
                    <tr key={d}>
                      <th scope="row" className="pr-1 text-left font-semibold text-subtle">
                        {d}
                      </th>
                      {hours.map((h) => {
                        const c = byKey.get(`${i + 1}-${h}`);
                        const enough = c && c.calls >= MIN_CALLS;
                        const share = enough ? rate(c) / max : 0;
                        const tip = c
                          ? `${d} ${String(h).padStart(2, '0')}:00 — ${c.calls} qo‘ng‘iroq, ${c.picked} ko‘tardi (${pctOf(c.picked / c.calls)}), ${c.sold} zakaz (${pctOf(c.sold / c.calls)})`
                          : `${d} ${String(h).padStart(2, '0')}:00 — qo‘ng‘iroq yo‘q`;
                        return (
                          <td
                            key={h}
                            title={tip}
                            aria-label={tip}
                            className={cx(
                              'h-8 rounded-[4px] text-center font-semibold',
                              share > 0.55 ? 'text-primary-fg' : 'text-fg',
                              !enough && 'text-subtle',
                            )}
                            style={{
                              background: enough
                                ? `color-mix(in oklab, var(--primary) ${Math.round(12 + share * 88)}%, var(--card))`
                                : 'var(--muted)',
                            }}
                          >
                            {enough ? Math.round(rate(c) * 100) : c ? '·' : ''}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="flex flex-wrap items-center gap-2 text-xs text-subtle">
              <span>
                Katakdagi son — {metric === 'sotuv' ? 'zakaz bilan tugagan' : 'mijoz ko‘targan'} qo‘ng‘iroqlar foizi.
              </span>
              <span className="flex items-center gap-1">
                past
                <span
                  aria-hidden
                  className="h-2.5 w-24 rounded-sm"
                  style={{
                    background:
                      'linear-gradient(90deg, color-mix(in oklab, var(--primary) 12%, var(--card)), var(--primary))',
                  }}
                />
                yuqori ({pctOf(max)})
              </span>
              <span>· “·” — {MIN_CALLS} tadan kam qo‘ng‘iroq (xulosa uchun kam).</span>
            </p>
          </>
        )}
      </div>
    </Card>
  );
}

function Best({
  title,
  rows,
  fmt,
  word,
}: {
  title: string;
  rows: { label: string; r: number; calls: number }[];
  fmt: (r: number) => string;
  word: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-muted px-3 py-2.5">
      <div className="mb-1 text-xs font-semibold text-subtle">{title}</div>
      {rows.length === 0 ? (
        <p className="text-sm text-subtle">Ma’lumot kam</p>
      ) : (
        <ol className="flex flex-col gap-0.5 text-sm">
          {rows.map((r, i) => (
            <li key={r.label} className="flex justify-between gap-2">
              <span>
                {i + 1}. <b>{r.label}</b>
              </span>
              <span className="text-subtle">
                {fmt(r.r)} {word} · {r.calls} ta
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
