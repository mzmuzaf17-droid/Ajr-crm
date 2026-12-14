import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { date, money } from '@/lib/format';
import { ALL_ROLES, ORDER_STATUS_LABEL } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';

export const metadata = { title: 'Buyurtmalar' };

interface Row {
  id: string;
  status: string;
  total: number;
  course_days: number | null;
  created_at: Date;
  operator_name: string | null;
  room_name: string | null;
  courier_name: string | null;
  full_name: string | null;
  phone: string | null;
  region: string | null;
  address: string | null;
  items: string | null;
}

const SUBTITLE: Record<string, string> = {
  logistics: 'Tasdiqlangan buyurtmalar, barcha xonalardan.',
  courier: 'Sizga berilgan buyurtmalar.',
  accountant: 'Muvaffaqiyatli buyurtmalar, barcha xonalardan.',
};

/** Read-only order list; rows and customer columns follow the role (public.order_list). Actions: step 9. */
export default async function OrdersPage() {
  const me = await requireMe(ALL_ROLES);
  const rows = await db(me, (tx) => tx.q<Row>('select * from public.order_list()'));
  return (
    <>
      <PageHeader title="Buyurtmalar" subtitle={SUBTITLE[me.role] ?? 'Sizning lidlaringiz buyurtmalari.'} />
      {rows.length === 0 ? (
        <EmptyState title="Hozircha buyurtma yo‘q">Buyurtma paydo bo‘lishi bilan shu yerda ko‘rinadi.</EmptyState>
      ) : (
        <Card className="min-w-0 overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-subtle">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-semibold">Sana</th>
                <th className="px-4 py-3 font-semibold">Holat</th>
                {rows[0]!.phone !== null && <th className="px-4 py-3 font-semibold">Mijoz</th>}
                <th className="px-4 py-3 font-semibold">Mahsulotlar</th>
                <th className="px-4 py-3 text-right font-semibold">Summa</th>
                <th className="px-4 py-3 font-semibold">Operator</th>
                <th className="px-4 py-3 font-semibold">Kuryer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="px-4 py-3 whitespace-nowrap">{date(r.created_at)}</td>
                  <td className="px-4 py-3">
                    <Badge className="bg-muted text-fg">{ORDER_STATUS_LABEL[r.status] ?? r.status}</Badge>
                  </td>
                  {r.phone !== null && (
                    <td className="px-4 py-3">
                      <div className="font-semibold">{r.full_name}</div>
                      <div className="whitespace-nowrap">{formatPhone(r.phone)}</div>
                      <div className="text-subtle">{[r.region, r.address].filter(Boolean).join(', ') || '—'}</div>
                    </td>
                  )}
                  <td className="px-4 py-3">
                    {r.items ?? '—'}
                    {r.course_days ? <div className="text-subtle">kurs: {r.course_days} kun</div> : null}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold whitespace-nowrap">{money(r.total)}</td>
                  <td className="px-4 py-3">
                    {r.operator_name ?? '—'}
                    {r.room_name && <div className="text-subtle">{r.room_name}</div>}
                  </td>
                  <td className="px-4 py-3">{r.courier_name ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
