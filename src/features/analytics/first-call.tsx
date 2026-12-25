import { Card, cx } from '@/components/ui';
import { number, pct } from '@/lib/format';

interface Counts {
  ok: number;
  late: number;
  waiting: number;
}
/** public.first_call_report() (B4.2, docs/loyiha.md 17). */
export interface FirstCallReport extends Counts {
  rows: (Counts & { key: string | null; name: string })[];
}

/** New leads of the period: called within 15 working minutes or not, by operator. */
export function FirstCall({ r }: { r: FirstCallReport }) {
  return (
    <Card aria-labelledby="first-call-title" className="overflow-hidden">
      <div className="px-5 pt-4 pb-2">
        <h2 id="first-call-title" className="text-[15px] font-bold">
          Birinchi qo‘ng‘iroq: 15 daqiqada
        </h2>
        <p className="text-xs text-subtle">
          Faqat ish vaqti sanaladi: 09:00–21:00, xonaning ish kunlari. Kechasi kelgan lidga ertalab 09:15 gacha
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] text-sm">
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 font-semibold">Operator</th>
              <th className="px-4 py-2 text-right font-semibold">Vaqtida</th>
              <th className="px-4 py-2 text-right font-semibold">Kechikdi</th>
              <th className="px-4 py-2 text-right font-semibold">Vaqti bor</th>
              <th className="px-4 py-2 text-right font-semibold">Vaqtida, %</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-4 text-center text-subtle">
                  Shu davrda yangi lid yo‘q
                </td>
              </tr>
            )}
            {r.rows.map((x) => (
              <Line key={x.key ?? 'none'} x={x} name={x.name} />
            ))}
          </tbody>
          {r.rows.length > 0 && (
            <tfoot className="border-t border-line bg-muted/60 font-semibold">
              <Line x={r} name="Jami" total />
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

function Line({ x, name, total }: { x: Counts; name: string; total?: boolean }) {
  return (
    <tr className={cx(!total && 'border-b border-line last:border-0')} data-first-call={name}>
      <td className="px-4 py-2 font-medium whitespace-nowrap">{name}</td>
      <td className="px-4 py-2 text-right tabular-nums">{number(x.ok)}</td>
      <td className={cx('px-4 py-2 text-right tabular-nums', x.late > 0 && 'text-danger')}>{number(x.late)}</td>
      <td className="px-4 py-2 text-right tabular-nums">{number(x.waiting)}</td>
      <td className="px-4 py-2 text-right font-semibold tabular-nums">{pct(x.ok, x.ok + x.late)}</td>
    </tr>
  );
}
