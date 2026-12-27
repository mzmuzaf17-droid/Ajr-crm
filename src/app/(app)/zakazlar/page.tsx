import { Search } from 'lucide-react';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { FilterForm } from '@/components/filter-form';
import { Button, Card, cx, EmptyState, inputClass, PageHeader, SegCount, segItem, segTrack } from '@/components/ui';
import type { CourierOption } from '@/features/delivery/order-actions';
import { OrderList } from '@/features/delivery/order-list';
import type { DeliveryState, PathOrder, ReturnReason } from '@/features/delivery/rules';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, when } from '@/lib/format';

export const metadata = { title: 'Zakazlar' };

const PARTS = [
  { key: 'berish', step: 'give', label: 'Kuryerga berish kerak', empty: 'Kuryerga beriladigan zakaz yo‘q' },
  { key: 'yolda', step: 'way', label: 'Kuryerda', empty: 'Hozir kuryerda zakaz yo‘q' },
  { key: 'natija', step: 'done', label: 'Natija', empty: 'Oxirgi 30 kunda natija yo‘q' },
] as const;
const SIZE = 50;

interface Desk {
  counts: { give: number; way: number; done: number };
  total: number;
  sum: number;
  rows: {
    order_id: string;
    version: number;
    full_name: string;
    phone: string;
    address: string | null;
    note: string | null;
    items: PathOrder['items'];
    total: number;
    taken_total: number | null;
    delivery_date: string | null;
    state: DeliveryState | null;
    courier_id: string | null;
    courier_name: string | null;
    return_reason: ReturnReason | null;
    finished_at: string | null;
  }[];
}

/** B1.4 (docs/loyiha.md 17): the whole work of the logistics on one page. The data comes from logistics_orders only. */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe(['logistics', 'admin']);
  const sp = await searchParams;
  const part = PARTS.find((p) => p.key === sp.bolim) ?? PARTS[0];
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 60) : '';
  const page = typeof sp.sahifa === 'string' && /^[1-9]\d{0,3}$/.test(sp.sahifa) ? Number(sp.sahifa) : 1;
  const { desk, couriers, dial } = await db(me, async (tx) => {
    const [[desk], couriers, [tel]] = await Promise.all([
      tx.q<{ r: Desk }>('select public.logistics_orders($1, $2, $3, $4) as r', [part.step, q, SIZE, (page - 1) * SIZE]),
      tx.q<CourierOption>('select id, full_name from public.couriers where is_active order by full_name'),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
    ]);
    return { desk: desk!.r, couriers, dial: tel?.v ?? DEFAULT_DIAL };
  });
  const href = (patch: { bolim?: string; sahifa?: number; q?: string }) => {
    const p = new URLSearchParams();
    const v = { bolim: part.key, q, ...patch };
    if (v.bolim !== PARTS[0].key) p.set('bolim', v.bolim);
    if (v.q) p.set('q', v.q);
    if (v.sahifa && v.sahifa > 1) p.set('sahifa', String(v.sahifa));
    return `/zakazlar${p.size ? `?${p}` : ''}`;
  };
  const now = new Date();
  const pages = Math.max(1, Math.ceil(desk.total / SIZE));
  const day = (d: string) => date(`${d}T12:00:00+05:00`);
  return (
    <>
      <AutoRefresh seconds={15} />
      <PageHeader title="Zakazlar" subtitle={`${number(desk.total)} ta · ${money(desk.sum)}`} />
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Zakazlar bo‘limlari" className={cx(segTrack(), 'max-w-full max-md:w-full')}>
          {PARTS.map((p) => (
            <Link
              key={p.key}
              href={href({ bolim: p.key })}
              aria-current={p === part ? 'page' : undefined}
              className={cx(
                segItem(p === part, 'gap-2 pr-2'),
                'max-md:flex-1 max-md:gap-1 max-md:px-1.5 max-md:text-center max-md:text-[13px] max-md:leading-tight max-md:first:flex-2 max-md:whitespace-normal',
              )}
            >
              {p.label} <SegCount active={p === part}>{number(desk.counts[p.step])}</SegCount>
            </Link>
          ))}
        </nav>
        <FilterForm action="/zakazlar" className="flex min-w-0 flex-[1_1_260px] gap-2 md:max-w-sm">
          {part !== PARTS[0] && <input type="hidden" name="bolim" value={part.key} />}
          <input
            key={q}
            name="q"
            type="search"
            defaultValue={q}
            maxLength={60}
            aria-label="Mijoz yoki telefon"
            placeholder="Mijoz yoki telefon"
            className={cx(inputClass, 'min-w-0 max-md:min-h-11 max-md:text-[16px]')}
          />
          <Button type="submit" variant="outline" aria-label="Qidirish" className="max-md:min-h-11">
            <Search className="size-4" aria-hidden />
          </Button>
        </FilterForm>
      </div>
      {desk.rows.length === 0 ? (
        <Card>
          <EmptyState title={q ? 'Topilmadi' : part.empty}>
            {q ? (
              <Link href={href({ q: '' })} className="underline">
                Hammasini ko‘rsatish
              </Link>
            ) : (
              part.step === 'give' && 'ROP tasdiqlagan zakazlar shu yerga tushadi.'
            )}
          </EmptyState>
        </Card>
      ) : (
        <OrderList
          role={me.role}
          couriers={couriers}
          rows={desk.rows.map((r) => ({
            order: {
              id: r.order_id,
              version: r.version,
              approval: 'ok',
              state: r.state,
              fix: null,
              fix_note: null,
              total: r.total,
              taken_total: r.taken_total,
              courier_id: r.courier_id,
              courier_name: r.courier_name,
              delivery_date: r.delivery_date,
              reason: r.return_reason,
              items: r.items,
            },
            name: r.full_name,
            lead: null,
            phone: r.phone,
            dial: dialHref(r.phone, dial),
            address: r.address ?? '',
            note: r.note,
            meta: [
              r.delivery_date && `${part.step === 'give' ? 'Mijoz kutadi' : 'Yetkazish'}: ${day(r.delivery_date)}`,
              part.step !== 'give' && r.courier_name && `kuryer ${r.courier_name}`,
              r.finished_at && `belgilandi ${when(r.finished_at, now)}`,
            ]
              .filter(Boolean)
              .join(' · '),
          }))}
        />
      )}
      {pages > 1 && (
        <nav aria-label="Sahifalar" className="flex items-center justify-between gap-3 text-sm">
          {page > 1 ? <Link href={href({ sahifa: page - 1 })}>← Oldingi</Link> : <span />}
          <span className="text-subtle">
            {page} / {pages}
          </span>
          {page < pages ? <Link href={href({ sahifa: page + 1 })}>Keyingi →</Link> : <span />}
        </nav>
      )}
    </>
  );
}
