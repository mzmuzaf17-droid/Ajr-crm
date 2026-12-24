import { cx, EmptyState } from '@/components/ui';
import { number } from '@/lib/format';

const MEDAL = ['bg-[#f2c14e] text-[#3a2a08]', 'bg-[#c9d1de] text-[#1f2937]', 'bg-[#d08b52] text-[#2b1606]'];

export function PlaceBadge({ place }: { place: number }) {
  return (
    <span
      className={cx(
        'inline-flex size-8 items-center justify-center rounded-full text-sm font-bold',
        MEDAL[place - 1] ?? 'bg-muted text-subtle',
      )}
      aria-label={`${place}-o‘rin`}
    >
      {place}
    </span>
  );
}

export interface RankRow {
  id: string;
  place: number;
  name: string;
  /** "Siz", "ROP Bobur Aliyev" */
  sub?: string;
  orders: number;
  total: number;
  /** plan of the month, % */
  progress: number | null;
  mine: boolean;
}

const row = 'grid items-center gap-x-3 px-3.5 @min-[640px]:gap-x-[18px] @min-[640px]:px-5';
const cols = (plan: boolean) =>
  cx(
    'grid-cols-[32px_minmax(0,1fr)_auto]',
    plan
      ? '@min-[640px]:grid-cols-[36px_minmax(150px,1.2fr)_90px_140px_minmax(120px,1fr)]'
      : '@min-[640px]:grid-cols-[36px_minmax(150px,1fr)_90px_160px]',
  );

/** One look for operators and for rooms (U34). A phone shows the place, the name and the orders with their sum. */
export function RankTable({ rows, who, plan }: { rows: RankRow[]; who: 'Operator' | 'Xona'; plan: boolean }) {
  if (rows.length === 0)
    return <EmptyState title={who === 'Xona' ? 'Hali operatori bor xona yo‘q' : 'Reytingda hali operator yo‘q'} />;
  return (
    <div role="table" aria-label={who === 'Xona' ? 'Xonalar reytingi' : 'Operatorlar reytingi'}>
      <div role="rowgroup" className="@max-[639px]:sr-only">
        <div role="row" className={cx(row, cols(plan), 'h-10 text-[13px] text-subtle')}>
          <span role="columnheader">O‘rin</span>
          <span role="columnheader">{who}</span>
          <span role="columnheader" className="text-right">
            Zakaz
          </span>
          <span role="columnheader" className="text-right">
            Summa, so‘m
          </span>
          {plan && <span role="columnheader">Oy rejasi</span>}
        </div>
      </div>
      <div role="rowgroup">
        {rows.map((r, i) => (
          <div
            role="row"
            key={r.id}
            data-rank={r.place}
            aria-current={r.mine ? 'true' : undefined}
            className={cx(
              row,
              cols(plan),
              'min-h-[62px] border-t @min-[640px]:min-h-[58px]',
              r.mine ? 'rounded-[14px] border-transparent bg-primary-soft' : 'border-line',
              i > 0 && rows[i - 1]!.mine && 'border-transparent',
            )}
          >
            <span role="cell">
              <span
                className={cx(
                  'flex size-8 items-center justify-center rounded-full font-semibold tabular-nums',
                  r.place <= 3 ? 'bg-primary text-primary-fg' : 'bg-muted',
                )}
              >
                {r.place}
              </span>
            </span>
            <span role="cell" className="min-w-0 leading-[19px]">
              <span className="block truncate font-semibold">{r.name}</span>
              {r.sub && <span className="block truncate text-[13px] text-subtle">{r.sub}</span>}
            </span>
            <span role="cell" className="text-right font-semibold whitespace-nowrap tabular-nums">
              {number(r.orders)} ta
              <span aria-hidden className="block text-[13px] leading-[19px] font-normal text-subtle @min-[640px]:hidden">
                {number(r.total)}
              </span>
            </span>
            <span role="cell" className="text-right whitespace-nowrap tabular-nums @max-[639px]:sr-only">
              {number(r.total)}
            </span>
            {plan && (
              <span role="cell" className="@max-[639px]:sr-only">
                {r.progress === null ? (
                  <span className="text-[13px] text-subtle">Reja yo‘q</span>
                ) : (
                  <span className="flex items-center gap-3">
                    <span aria-hidden className="h-1.5 flex-1 overflow-hidden rounded-[3px] bg-n-avatar">
                      <span
                        className="block h-full rounded-[3px]"
                        style={{ width: `${Math.min(100, r.progress)}%`, background: 'var(--chart-main)' }}
                      />
                    </span>
                    <span className="w-[42px] text-right tabular-nums">{r.progress}%</span>
                  </span>
                )}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
