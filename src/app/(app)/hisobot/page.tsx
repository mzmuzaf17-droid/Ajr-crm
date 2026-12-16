import { buttonClass, Card, EmptyState, PageHeader } from '@/components/ui';
import { loadSalary, parseMonth, REPORT_ROLES, totals } from '@/features/reports/salary';
import { requirePerm } from '@/lib/auth';
import { money, number } from '@/lib/format';

export const metadata = { title: 'Hisobot' };

const COLS = [
  ['leads', 'Lidlar', number],
  ['orders', 'Buyurtmalar', number],
  ['orders_sum', 'Buyurtma summasi', money],
  ['success', 'Muvaffaqiyatli', number],
  ['success_sum', 'Muvaffaqiyatli summa', money],
  ['refused', 'Rad etildi', number],
  ['pay', 'Oylik (10 %)', money],
] as const;

/** Month report per room and operator; pay = 10 % of orders logistics closed as "Muvaffaqiyatli" (public.salary_report). */
export default async function ReportPage({ searchParams }: { searchParams: Promise<{ oy?: string }> }) {
  const me = await requirePerm('reports', REPORT_ROLES);
  const month = parseMonth((await searchParams).oy);
  const rows = await loadSalary(me, month);
  const t = totals(rows);
  return (
    <>
      <PageHeader
        title="Hisobot"
        subtitle="Oylik — muvaffaqiyatli buyurtmalar summasining 10 foizi (yopilgan oy bo‘yicha)."
        actions={
          <>
            <form className="flex items-end gap-2" action="/hisobot">
              <input
                type="month"
                name="oy"
                defaultValue={month}
                aria-label="Oy"
                className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
              />
              <button className={buttonClass('outline')}>Ko‘rsatish</button>
            </form>
            <a className={buttonClass('primary')} href={`/api/hisobot?oy=${month}`} download>
              Excel yuklab olish
            </a>
          </>
        }
      />
      {rows.length === 0 ? (
        <EmptyState title="Bu oyda ma’lumot yo‘q">Boshqa oyni tanlang.</EmptyState>
      ) : (
        <Card className="min-w-0 overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-subtle">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-semibold">Xona</th>
                <th className="px-4 py-3 font-semibold">Operator</th>
                {COLS.map(([k, l]) => (
                  <th key={k} className="px-4 py-3 text-right font-semibold">
                    {l}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.user_id} className="border-b border-line">
                  <td className="px-4 py-3 text-subtle">{r.room_name ?? '—'}</td>
                  <td className="px-4 py-3 font-medium">{r.operator_name}</td>
                  {COLS.map(([k, , f]) => (
                    <td key={k} className="px-4 py-3 text-right tabular-nums">
                      {f(r[k])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="px-4 py-3" colSpan={2}>
                  Jami
                </td>
                {COLS.map(([k, , f]) => (
                  <td key={k} className="px-4 py-3 text-right tabular-nums">
                    {f(t[k])}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </Card>
      )}
    </>
  );
}
