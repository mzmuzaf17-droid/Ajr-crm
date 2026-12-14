import { Avatar, cx, EmptyState } from '@/components/ui';
import { money, number } from '@/lib/format';
import type { RatingPeriod, RatingRow } from './queries';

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

export function RatingTable({ rows, period }: { rows: RatingRow[]; period: RatingPeriod }) {
  if (rows.length === 0) return <EmptyState title="Reytingda hali operator yo‘q" />;
  const month = period === 'month';
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm">
        <thead className="text-left text-xs text-subtle">
          <tr className="border-b border-line">
            <th className="w-16 px-4 py-2.5 font-semibold">O‘rin</th>
            <th className="px-4 py-2.5 font-semibold">Operator</th>
            <th className="px-4 py-2.5 text-right font-semibold">Buyurtmalar</th>
            <th className="px-4 py-2.5 text-right font-semibold">Summa</th>
            {month && <th className="w-44 px-4 py-2.5 font-semibold">Reja</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr
              key={r.user_id}
              aria-current={r.is_me ? 'true' : undefined}
              className={cx('border-b border-line last:border-0', r.is_me && 'bg-primary-soft')}
            >
              <td className="px-4 py-2.5">
                <PlaceBadge place={r.place} />
              </td>
              <td className="px-4 py-2.5">
                <span className="flex items-center gap-2.5">
                  <Avatar name={r.full_name} size={30} />
                  <span className="font-semibold">{r.full_name}</span>
                  {r.is_me && <span className="text-xs font-semibold text-primary-strong">(siz)</span>}
                </span>
              </td>
              <td className="px-4 py-2.5 text-right text-base font-bold">{number(r.orders)} ta</td>
              <td className="px-4 py-2.5 text-right whitespace-nowrap">{money(r.total)}</td>
              {month && (
                <td className="px-4 py-2.5">
                  {r.progress == null ? (
                    <span className="text-xs text-subtle">Reja yo‘q</span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <span
                          className="block h-full rounded-full bg-success"
                          style={{ width: `${Math.min(100, r.progress)}%` }}
                        />
                      </span>
                      <span className="w-10 text-right text-xs font-semibold">{r.progress}%</span>
                    </span>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
