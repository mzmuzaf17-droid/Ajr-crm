import Link from 'next/link';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import { Badge, Card, cx, EmptyState, PageHeader } from '@/components/ui';
import { DELIVERY_LABEL, RETURN_REASON_LABEL, type DeliveryState, type ReturnReason } from '@/features/delivery/rules';
import { db, requireMe } from '@/lib/auth';
import { date, localDateISO, money, number } from '@/lib/format';
import { PrintButton } from './print-button';

export const metadata = { title: 'Kuryerlar' };

/** B1.2 (docs/loyiha.md 17): the courier's daily list — screen and print. Numbers come from v_courier_day. */
interface Row {
  order_id: string;
  /** null for the logistics: it does not open client cards (B1.4) */
  lead_id: string | null;
  courier_id: string;
  courier_name: string;
  courier_phone: string;
  delivery_state: DeliveryState;
  return_reason: ReturnReason | null;
  full_name: string;
  phone: string;
  region: string | null;
  address: string | null;
  note: string | null;
  items: string;
  total: number;
  /** money taken; less than `total` when only a part was taken */
  received: number | null;
  owner_name: string | null;
}
interface Totals {
  n: number;
  total: number;
  delivered_n: number;
  delivered: number;
  returned_n: number;
  waiting_n: number;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

const STATE_TONE: Record<DeliveryState, string> = {
  with_courier: 'bg-muted text-fg',
  delivered: 'bg-success-soft text-success-strong',
  returned: 'bg-danger-soft text-danger-strong',
  canceled: 'bg-muted text-subtle',
};

/** "Viloyat, manzil" — the region only when the address does not already start with it. */
const placeText = (region: string | null, address: string | null) =>
  (address && region && address.toLowerCase().startsWith(region.toLowerCase())
    ? address
    : [region, address].filter(Boolean).join(', ')) || '—';

const phoneText = (p: string) => `${p.slice(0, 4)} ${p.slice(4, 6)} ${p.slice(6, 9)} ${p.slice(9, 11)} ${p.slice(11)}`;

export default async function CouriersDayPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['rop', 'admin', 'logistics']);
  const sp = await searchParams;
  const day = sp.kun && DAY.test(sp.kun) ? sp.kun : localDateISO();
  const courierId = sp.kuryer && UUID.test(sp.kuryer) ? sp.kuryer : null;

  const data = await db(me, async (tx) => {
    const filter = `delivery_date = $1::date and ($2::uuid is null or courier_id = $2::uuid)`;
    // The logistics has the same list for every room, without the lead and the operator.
    const desk = me.role === 'logistics';
    const from = desk
      ? 'public.logistics_courier_day($1::date) where ($2::uuid is null or courier_id = $2::uuid)'
      : `public.v_courier_day where ${filter}`;
    const [couriers, rows, [totals]] = await Promise.all([
      tx.q<{ id: string; full_name: string; is_active: boolean }>(
        `select id, full_name, is_active from public.couriers
         where is_active or id in (select courier_id from ${desk ? 'public.logistics_courier_day($1::date)' : 'public.v_courier_day where delivery_date = $1::date'})
         order by full_name`,
        [day],
      ),
      tx.q<Row>(
        `select order_id, ${desk ? 'null::uuid as lead_id' : 'lead_id'}, courier_id, courier_name, courier_phone, delivery_state, return_reason,
           full_name, phone, region, address, note, items, total::float8 as total, received::float8 as received,
           ${desk ? 'null::text as owner_name' : 'owner_name'}
         from ${from}
         order by courier_name, region nulls last, address nulls last, full_name`,
        [day, courierId],
      ),
      tx.q<Totals>(
        `select count(*)::int as n, coalesce(sum(total), 0)::float8 as total,
           count(*) filter (where delivery_state = 'delivered')::int as delivered_n,
           coalesce(sum(received) filter (where delivery_state = 'delivered'), 0)::float8 as delivered,
           count(*) filter (where delivery_state = 'returned')::int as returned_n,
           count(*) filter (where delivery_state = 'with_courier')::int as waiting_n
         from ${from}`,
        [day, courierId],
      ),
    ]);
    return { couriers, rows, totals: totals! };
  });

  const { couriers, rows, totals } = data;
  const courier = couriers.find((c) => c.id === courierId) ?? null;
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.courier_id, [...(groups.get(r.courier_id) ?? []), r]);

  return (
    <>
      <PageHeader
        title="Kuryer ro‘yxati"
        subtitle={`${date(day)} · ${courier ? courier.full_name : 'barcha kuryerlar'}`}
        actions={rows.length > 0 ? <PrintButton /> : undefined}
      />

      <FilterForm className="flex flex-wrap items-end gap-2 print:hidden" action="/kuryerlar">
        <DateField key={day} name="kun" defaultValue={day} aria-label="Yetkazish sanasi" className="w-44" />
        <select
          name="kuryer"
          defaultValue={courierId ?? ''}
          aria-label="Kuryer"
          className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
        >
          <option value="">Barcha kuryerlar</option>
          {couriers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.full_name}
              {c.is_active ? '' : ' (faol emas)'}
            </option>
          ))}
        </select>
      </FilterForm>

      <div
        data-testid="courier-day-totals"
        className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4 print:gap-2 [&>*]:min-w-0"
      >
        <Total label="Buyurtmalar" value={`${number(totals.n)} ta`} />
        <Total label="Olinadigan pul (jami)" value={money(totals.total)} />
        <Total label="Uspeshka" value={`${number(totals.delivered_n)} ta · ${money(totals.delivered)}`} />
        <Total label="Kuryerda / Atkaz" value={`${number(totals.waiting_n)} ta / ${number(totals.returned_n)} ta`} />
      </div>

      {rows.length === 0 ? (
        <Card>
          <EmptyState title="Bu kunga kuryerga berilgan buyurtma yo‘q">
            Logistika “Zakazlar” sahifasida zakazni kuryerga bersa, shu yerda chiqadi.
          </EmptyState>
        </Card>
      ) : (
        [...groups.values()].map((list, gi) => {
          const first = list[0]!;
          const sum = list.reduce((s, r) => s + r.total, 0);
          return (
            <Card
              key={first.courier_id}
              className={cx('overflow-hidden p-0 print:border-0', gi > 0 && 'print:break-before-page')}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
                <h2 className="text-base font-bold">
                  {first.courier_name}{' '}
                  <span className="text-sm font-normal whitespace-nowrap text-subtle">
                    {phoneText(first.courier_phone)}
                  </span>
                </h2>
                <div className="text-sm text-subtle">
                  {list.length} ta · <span className="font-semibold text-fg">{money(sum)}</span>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-sm print:min-w-0 print:text-[11px]">
                  <thead className="bg-muted text-left text-xs text-subtle print:bg-transparent">
                    <tr>
                      <th className="w-8 px-3 py-2 font-semibold">№</th>
                      <th className="px-3 py-2 font-semibold">Mijoz</th>
                      <th className="px-3 py-2 font-semibold">Telefon</th>
                      <th className="px-3 py-2 font-semibold">Manzil</th>
                      <th className="px-3 py-2 font-semibold">Mahsulot</th>
                      <th className="px-3 py-2 text-right font-semibold">Summa</th>
                      <th className="px-3 py-2 font-semibold">Holat</th>
                      <th className="hidden w-28 px-3 py-2 font-semibold print:table-cell">Imzo / izoh</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((r, i) => (
                      <tr key={r.order_id} className="border-t border-line align-top print:break-inside-avoid">
                        <td className="px-3 py-2 text-subtle">{i + 1}</td>
                        <td className="px-3 py-2 font-medium">
                          {r.lead_id ? (
                            <Link href={`/lid/${r.lead_id}`} className="hover:underline print:no-underline">
                              {r.full_name}
                            </Link>
                          ) : (
                            r.full_name
                          )}
                          {r.owner_name && (
                            <div className="text-xs font-normal text-subtle print:hidden">{r.owner_name}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap tabular-nums">{phoneText(r.phone)}</td>
                        <td className="px-3 py-2">
                          {placeText(r.region, r.address)}
                          {r.note && <div className="text-xs text-subtle">{r.note}</div>}
                        </td>
                        <td className="px-3 py-2">{r.items || '—'}</td>
                        <td className="px-3 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
                          {money(r.total)}
                          {r.received !== null && r.received !== r.total && (
                            <div className="text-xs font-normal text-subtle">olindi: {money(r.received)}</div>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <Badge className={cx('whitespace-nowrap', STATE_TONE[r.delivery_state])}>
                            {DELIVERY_LABEL[r.delivery_state]}
                          </Badge>
                          {r.return_reason && (
                            <div className="mt-1 text-xs text-subtle">{RETURN_REASON_LABEL[r.return_reason]}</div>
                          )}
                        </td>
                        <td className="hidden border-l border-line px-3 py-2 print:table-cell" />
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-line font-semibold">
                      <td className="px-3 py-2" colSpan={5}>
                        Jami: {list.length} ta
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{money(sum)}</td>
                      <td className="px-3 py-2" />
                      <td className="hidden print:table-cell" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </Card>
          );
        })
      )}
    </>
  );
}

function Total({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-card border border-panel-line bg-card px-4 py-3 shadow-card print:rounded-none print:px-2 print:py-1">
      <div className="text-xs text-subtle">{label}</div>
      <div className="mt-1 text-lg font-bold whitespace-nowrap tabular-nums print:text-sm">{value}</div>
    </div>
  );
}
