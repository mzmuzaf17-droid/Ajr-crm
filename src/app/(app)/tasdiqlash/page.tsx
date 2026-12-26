import { AutoRefresh } from '@/components/auto-refresh';
import { Card, EmptyState, PageHeader } from '@/components/ui';
import { OrderList } from '@/features/delivery/order-list';
import type { PathOrder } from '@/features/delivery/rules';
import { askNote, type PriceFormat } from '@/features/leads/prices';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, when } from '@/lib/format';

export const metadata = { title: 'Tasdiqlash' };

interface Row {
  order_id: string;
  lead_id: string;
  room_name: string | null;
  operator_name: string | null;
  placed_at: Date;
  delivery_date: string | null;
  delivery_version: number;
  full_name: string;
  phone: string;
  address: string | null;
  note: string | null;
  total: number;
  price_format: PriceFormat | null;
  table_total: number | null;
  pipeline: 'lidlar' | 'baza';
  first_order: boolean | null;
  items: PathOrder['items'];
}

/** B1.4 (docs/loyiha.md 17): orders of the ROP's own room waiting for an answer, the oldest first; the admin sees all. */
export default async function ApprovePage() {
  const me = await requireMe(['rop', 'admin']);
  const { rows, sums, dial } = await db(me, async (tx) => {
    const [rows, [sums], [tel]] = await Promise.all([
      tx.q<Row>(
        `select order_id, lead_id, room_name, operator_name, placed_at, delivery_date::text, delivery_version, full_name,
           phone, address, note, total::float8 as total, price_format, table_total::float8 as table_total, pipeline, items,
           public.first_baza_order(order_id) as first_order
         from public.v_order_desk where step = 'waiting' order by placed_at, order_id limit 100`,
      ),
      tx.q<{ n: number; total: number }>(
        `select count(*)::int as n, coalesce(sum(total), 0)::float8 as total from public.v_order_desk where step = 'waiting'`,
      ),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
    ]);
    return { rows, sums: sums!, dial: tel?.v ?? DEFAULT_DIAL };
  });
  const now = new Date();
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader
        title="Tasdiqlash"
        subtitle={sums.n ? `${number(sums.n)} ta zakaz kutmoqda · ${money(sums.total)}` : 'Kutayotgan zakaz yo‘q'}
      />
      {rows.length === 0 ? (
        <Card>
          <EmptyState title="Hammasi ko‘rib chiqilgan">Operator yangi zakaz ursa, shu yerga tushadi.</EmptyState>
        </Card>
      ) : (
        <OrderList
          role={me.role}
          couriers={[]}
          rows={rows.map((r) => ({
            order: {
              id: r.order_id,
              version: r.delivery_version,
              approval: 'waiting',
              state: null,
              fix: null,
              fix_note: null,
              total: r.total,
              taken_total: null,
              courier_id: null,
              courier_name: null,
              delivery_date: r.delivery_date,
              reason: null,
              items: r.items,
            },
            name: r.full_name,
            lead: r.lead_id,
            phone: r.phone,
            dial: dialHref(r.phone, dial),
            address: r.address ?? '',
            note: r.note,
            price: askNote(r, r.pipeline),
            meta: [
              r.delivery_date && `Yetkazish: ${date(`${r.delivery_date}T12:00:00+05:00`)}`,
              `${r.operator_name ?? 'Operator'}, ${when(r.placed_at, now)}`,
              me.role === 'admin' && r.room_name,
            ]
              .filter(Boolean)
              .join(' · '),
          }))}
        />
      )}
      {sums.n > rows.length && (
        <p className="text-sm text-subtle">
          Eng eski {rows.length} tasi ko‘rsatilgan. Ular ko‘rib chiqilgach, qolganlari chiqadi.
        </p>
      )}
    </>
  );
}
