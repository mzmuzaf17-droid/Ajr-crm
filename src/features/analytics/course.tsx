import Link from 'next/link';
import { Card, cx } from '@/components/ui';
import { date, number, pct } from '@/lib/format';
import { CutNav } from './cut-nav';

/** One line of public.course_report() (B2.4, docs/loyiha.md 17). */
interface CourseLine {
  name: string;
  delivered: number;
  asked: number;
  helped: number;
  not_yet: number;
  complaints: number;
}
export interface CourseReport {
  totals: CourseLine;
  by_operator: CourseLine[];
  by_product: CourseLine[];
  last_complaints: { lead_id: string; customer: string; product: string | null; note: string; at: string }[];
}

export const COURSE_CUTS = [
  ['operator', 'Operator'],
  ['mahsulot', 'Mahsulot'],
] as const;
export type CourseCut = (typeof COURSE_CUTS)[number][0];

const NUM = 'px-3 py-2 text-right tabular-nums';
const HEAD = 'px-3 py-2 text-right font-semibold';

/** Orders delivered in the period: was the customer asked, and what did they say. */
export function CourseResults({
  r,
  cut,
  hrefFor,
}: {
  r: CourseReport;
  cut: CourseCut;
  hrefFor: (cut: CourseCut) => string;
}) {
  const rows = cut === 'operator' ? r.by_operator : r.by_product;
  return (
    <Card aria-labelledby="course-title" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-2">
        <div>
          <h2 id="course-title" className="text-[15px] font-bold">
            Natija qo‘ng‘irog‘i: foyda va shikoyat
          </h2>
          <p className="text-xs text-subtle">
            Shu davrda yetkazilgan zakazlar. Foyda bor % = foyda bor ÷ javob yozilgan
          </p>
        </div>
        <CutNav cuts={COURSE_CUTS} cut={cut} hrefFor={hrefFor} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-sm">
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 font-semibold">Nomi</th>
              <th className={HEAD}>Yetkazilgan</th>
              <th className={HEAD}>Javob yozilgan</th>
              <th className={HEAD}>Foyda bor</th>
              <th className={HEAD}>Hali bilinmadi</th>
              <th className={HEAD}>Shikoyat</th>
              <th className="px-4 py-2 text-right font-semibold">Foyda bor %</th>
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
            {rows.map((x, i) => (
              <Line key={`${i}-${x.name}`} x={x} />
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="border-t border-line bg-muted/60 font-semibold" data-testid="course-total">
              <Line x={r.totals} total />
            </tfoot>
          )}
        </table>
      </div>
      {r.last_complaints.length > 0 && (
        <section aria-label="Oxirgi shikoyatlar" className="border-t border-line px-5 py-3 text-sm">
          <h3 className="mb-1 font-semibold">Oxirgi shikoyatlar</h3>
          <ul className="divide-y divide-line">
            {r.last_complaints.map((c) => (
              <li key={`${c.lead_id}-${c.at}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2">
                <Link href={`/lid/${c.lead_id}`} className="font-semibold text-primary hover:underline">
                  {c.customer}
                </Link>
                <span className="text-xs text-subtle">{[c.product, date(c.at)].filter(Boolean).join(' · ')}</span>
                <span className="w-full min-w-0 [overflow-wrap:anywhere]">{c.note}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}

function Line({ x, total }: { x: CourseLine; total?: boolean }) {
  return (
    <tr className={cx(!total && 'border-b border-line last:border-0')}>
      <td className="px-4 py-2 font-medium whitespace-nowrap">{x.name}</td>
      <td className={NUM}>{number(x.delivered)}</td>
      <td className={NUM}>{number(x.asked)}</td>
      <td className={NUM}>{number(x.helped)}</td>
      <td className={NUM}>{number(x.not_yet)}</td>
      <td className={cx(NUM, x.complaints > 0 && 'font-semibold text-danger')}>{number(x.complaints)}</td>
      <td className="px-4 py-2 text-right font-semibold tabular-nums">{pct(x.helped, x.asked)}</td>
    </tr>
  );
}
