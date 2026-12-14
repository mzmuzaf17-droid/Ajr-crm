import { Fragment } from 'react';
import { Badge, Card, EmptyState, PageHeader } from '@/components/ui';
import { OrderStatusPanel, type OrderStatusRow } from '@/features/orders/status-panel';
import { db, requireMe } from '@/lib/auth';
import { date, money } from '@/lib/format';
import { ALL_ROLES, ORDER_STATUS_LABEL } from '@/lib/labels';
import { formatPhone } from '@/lib/phone';

export const metadata = { title: 'Buyurtmalar' };

interface Row extends OrderStatusRow {
  lead_id: string;
  total: number;
  course_days: number | null;
  room_name: string | null;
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

/** Order list with the status panel; rows, columns and buttons follow the role (public.order_list, order_* functions). */
export default async function OrdersPage() {
  const me = await requireMe(ALL_ROLES);
  const { rows, couriers } = await db(me, async (tx) => ({
    rows: await tx.q<Row>('select * from public.order_list()'),
    couriers:
      me.role === 'logistics' || me.role === 'admin'
        ? await tx.q<{ id: string; full_name: string }>('select * from public.courier_list()')
        : [],
  }));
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
            <tbody>
              {rows.map((r) => (
                <Fragment key={r.id}>
                  <tr className="border-t border-line align-top">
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
                  <tr>
                    <td colSpan={7} className="px-4 pb-3">
                      <OrderStatusPanel order={r} role={me.role} couriers={couriers} />
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
