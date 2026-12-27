import { ChevronDown, Search } from 'lucide-react';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import {
  Button,
  Card,
  cx,
  EmptyState,
  inputClass,
  Kpi,
  PageHeader,
  SegCount,
  segItem,
  segTrack,
} from '@/components/ui';
import { orderStatus, STEP_TONE } from '@/features/delivery/rules';
import { ORDER_PARTS, partOf } from '@/features/orders/parts';
import { orderPath, type PathStep } from '@/features/orders/path';
import { listOrders, orderOperators, orderSummary, type OrderFilter, type OrderRow } from '@/features/orders/queries';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, when } from '@/lib/format';
import { PERIODS, periodRange } from '@/lib/period';
import { formatPhone } from '@/lib/phone';

export const metadata = { title: 'Buyurtmalar' };

const SIZE = 50;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * B1.5 "Buyurtmalar" (docs/loyiha.md 17): every order and how it went, by the day it was placed (this month first).
 * The operator sees their own, the ROP their room, the admin all (v_order_list keeps the row rules).
 */
export default async function OrdersSectionPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe(['operator', 'rop', 'admin']);
  const raw = await searchParams;
  const sp = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, typeof v === 'string' ? v : undefined]));
  const r = periodRange(sp);
  const part = partOf(sp.bolim);
  const q = sp.q?.trim().slice(0, 60) ?? '';
  const operator = me.role !== 'operator' && sp.operator && UUID.test(sp.operator) ? sp.operator : undefined;
  const page = sp.sahifa && /^[1-9]\d{0,3}$/.test(sp.sahifa) ? Number(sp.sahifa) : 1;
  const f: OrderFilter = { from: r.from, to: r.to, operator, q: q || undefined };
  const { sum, rows, people } = await db(me, async (tx) => {
    const [sum, rows, people] = await Promise.all([
      orderSummary(tx, f),
      listOrders(tx, f, part, page, SIZE),
      me.role === 'operator' ? Promise.resolve([]) : orderOperators(tx),
    ]);
    return { sum, rows, people };
  });

  const href = (patch: Record<string, string | number | undefined>) => {
    const v: Record<string, string | number | undefined> = {
      bolim: part.key,
      q,
      operator,
      ...(r.key === 'tanlov' ? { dan: r.from, gacha: r.to } : { davr: r.key }),
      ...patch,
    };
    const p = new URLSearchParams();
    for (const [k, x] of Object.entries(v)) {
      if (x === undefined || x === '' || (k === 'bolim' && x === 'hammasi') || (k === 'davr' && x === 'oy')) continue;
      if (k === 'sahifa' && Number(x) <= 1) continue;
      p.set(k, String(x));
    }
    return `/buyurtmalar${p.size ? `?${p}` : ''}`;
  };
  const shown = sum.parts[part.key];
  const pages = Math.max(1, Math.ceil(shown / SIZE));
  const now = new Date();
  const pct = (n: number) => (sum.count ? `${Math.round((n * 100) / sum.count)}%` : '—');

  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader
        title="Buyurtmalar"
        subtitle={`${date(r.from)} — ${date(r.to)} · ${number(sum.count)} ta zakaz · ${money(sum.total)}`}
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className={segTrack()} role="group" aria-label="Davr">
          {PERIODS.map(([k, l]) => (
            <Link
              key={k}
              href={href({ davr: k, dan: undefined, gacha: undefined, sahifa: undefined })}
              aria-current={r.key === k ? 'page' : undefined}
              className={segItem(r.key === k)}
            >
              {l}
            </Link>
          ))}
        </div>
        <FilterForm className="flex flex-wrap items-end gap-2" action="/buyurtmalar">
          {part.key !== 'hammasi' && <input type="hidden" name="bolim" value={part.key} />}
          <DateField
            key={`dan-${r.from}`}
            name="dan"
            defaultValue={r.from}
            max={r.to}
            aria-label="Sanadan"
            className="w-44"
          />
          <DateField
            key={`gacha-${r.to}`}
            name="gacha"
            defaultValue={r.to}
            min={r.from}
            aria-label="Sanagacha"
            className="w-44"
          />
          {people.length > 0 && (
            <select
              name="operator"
              defaultValue={operator ?? ''}
              aria-label="Operator"
              className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
            >
              <option value="">Barcha operatorlar</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name}
                </option>
              ))}
            </select>
          )}
          <div className="flex min-w-0 gap-2">
            <input
              key={q}
              name="q"
              type="search"
              defaultValue={q}
              maxLength={60}
              aria-label="Mijoz yoki telefon"
              placeholder="Mijoz yoki telefon"
              className={cx(inputClass, 'w-52 min-w-0 max-md:min-h-11 max-md:text-[16px]')}
            />
            <Button type="submit" variant="outline" aria-label="Qidirish" className="max-md:min-h-11">
              <Search className="size-4" aria-hidden />
            </Button>
          </div>
        </FilterForm>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-orders-summary>
        <Kpi label="Jami zakaz" value={`${number(sum.count)} ta`} hint={money(sum.total)} />
        <Kpi
          label="Uspeshka"
          value={`${number(sum.won)} ta`}
          hint={`${pct(sum.won)} · olingan ${money(sum.won_sum)}`}
        />
        <Kpi
          label="Atkaz"
          value={`${number(sum.lost)} ta`}
          hint={`${pct(sum.lost)} · ${money(sum.lost_sum)}`}
          tone="danger"
        />
        <Kpi label="Jarayonda (yo‘lda)" value={`${number(sum.process)} ta`} hint={money(sum.process_sum)} />
      </div>

      <nav aria-label="Holat bo‘yicha" className={cx(segTrack(), 'w-fit max-w-full')}>
        {ORDER_PARTS.map((p) => (
          <Link
            key={p.key}
            href={href({ bolim: p.key, sahifa: undefined })}
            aria-current={p === part ? 'page' : undefined}
            className={segItem(p === part, 'gap-2 pr-2')}
          >
            {p.label} <SegCount active={p === part}>{number(sum.parts[p.key])}</SegCount>
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <Card>
          <EmptyState title={q ? 'Topilmadi' : 'Bu davrda zakaz yo‘q'}>
            {q ? (
              <Link href={href({ q: undefined })} className="underline">
                Hammasini ko‘rsatish
              </Link>
            ) : (
              'Davrni o‘zgartirib ko‘ring.'
            )}
          </EmptyState>
        </Card>
      ) : (
        <ul className="flex flex-col gap-2" aria-label="Zakazlar">
          {rows.map((o) => (
            <li key={o.order_id}>
              <OrderItem o={o} now={now} />
            </li>
          ))}
        </ul>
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

const DOT: Record<PathStep['tone'], string> = {
  done: 'bg-primary',
  now: 'bg-warning',
  bad: 'bg-danger',
  won: 'bg-success',
};

/** One order: the main facts in one row; a press opens its whole way. */
function OrderItem({ o, now }: { o: OrderRow; now: Date }) {
  const status = orderStatus({
    approval: o.approval,
    state: o.delivery_state,
    fix: o.approval_reason,
    reason: o.return_reason,
    courier: o.courier_name,
  });
  const part = o.step === 'won' && o.taken_total != null && o.taken_total < o.total;
  return (
    <details data-order={o.order_id} className="group rounded-card border border-panel-line bg-card shadow-card">
      <summary className="grid cursor-pointer list-none gap-x-4 gap-y-1.5 px-4 py-3 text-sm md:grid-cols-[110px_minmax(0,1.3fr)_minmax(0,1.2fr)_120px_minmax(0,1fr)_minmax(0,1.2fr)_20px] md:items-center [&::-webkit-details-marker]:hidden">
        <span className="text-subtle tabular-nums max-md:order-last max-md:text-xs">{when(o.placed_at, now)}</span>
        <span className="min-w-0">
          <span className="block truncate font-semibold">{o.full_name}</span>
          <span className="block whitespace-nowrap text-subtle tabular-nums">{formatPhone(o.phone)}</span>
        </span>
        <span className="min-w-0 truncate">{o.items || '—'}</span>
        <span className="tabular-nums">
          <span className="block font-semibold">{money(o.total)}</span>
          {o.step === 'won' && (
            <span className="block text-xs text-success-strong">olingan: {part ? money(o.taken_total) : 'to‘liq'}</span>
          )}
        </span>
        <span className="min-w-0 truncate">
          {o.operator_name ?? '—'}
          {o.room_name && <span className="block text-xs text-subtle">{o.room_name}</span>}
        </span>
        <span className="min-w-0">
          <span
            data-order-step={o.step}
            className={cx('inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold', STEP_TONE[o.step])}
          >
            {status}
          </span>
          {o.done_at && <span className="mt-0.5 block text-xs text-subtle">{when(o.done_at, now)}</span>}
        </span>
        <ChevronDown
          className="size-4 text-subtle transition-transform group-open:rotate-180 max-md:hidden"
          aria-hidden
        />
      </summary>
      <div className="grid gap-4 border-t border-line px-4 py-3 text-sm md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <ol className="flex flex-col gap-2.5" aria-label="Zakaz yo‘li">
          {orderPath(o).map((s, i) => (
            <li key={i} className="flex gap-2.5">
              <span aria-hidden className={cx('mt-1.5 size-2.5 flex-none rounded-full', DOT[s.tone])} />
              <span>
                <span className="font-semibold">{s.label}</span>
                <span className="block text-subtle">
                  {[s.at && when(s.at, now), s.detail].filter(Boolean).join(' · ')}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] content-start gap-x-3 gap-y-1.5">
          <dt className="text-subtle">Manzil</dt>
          <dd>{o.address || '—'}</dd>
          {o.note && (
            <>
              <dt className="text-subtle">Izoh</dt>
              <dd>{o.note}</dd>
            </>
          )}
          {o.owner_name && o.owner_name !== o.operator_name && (
            <>
              <dt className="text-subtle">Lid egasi</dt>
              <dd>{o.owner_name}</dd>
            </>
          )}
          <dt className="sr-only">Karta</dt>
          <dd className="col-span-2 pt-1">
            <Link href={`/lid/${o.lead_id}`} className="font-semibold text-primary underline-offset-2 hover:underline">
              Mijoz kartasini ochish
            </Link>
          </dd>
        </dl>
      </div>
    </details>
  );
}
