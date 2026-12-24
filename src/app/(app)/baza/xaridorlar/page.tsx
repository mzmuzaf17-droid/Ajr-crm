import { ArrowLeft, ChevronLeft, ChevronRight, Database, Phone, Search } from 'lucide-react';
import Form from 'next/form';
import Link from 'next/link';
import { Button, Card, EmptyState, Input, PageHeader, cx } from '@/components/ui';
import { baseFilter, customerHistory, latestCustomerPurchase, listCustomers } from '@/features/customers/queries';
import { ReactivateButton } from '@/features/customers/reactivate-button';
import { CopyPhone } from '@/features/leads/copy-phone';
import { StageBadge } from '@/features/leads/stage-badge';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';
import { date, money, number } from '@/lib/format';
import { formatPhone } from '@/lib/phone';

export const metadata = { title: 'Eski xaridorlar' };
type SP = Record<string, string | string[] | undefined>;
const ICON =
  'flex size-9 shrink-0 items-center justify-center rounded-full text-subtle hover:bg-primary-soft hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-primary';

export default async function CustomerBase({ searchParams }: { searchParams: Promise<SP> }) {
  const [me, sp] = await Promise.all([requireMe(), searchParams]);
  const filter = { ...baseFilter(sp), onlyBuyers: true };
  const selected = typeof sp.mijoz === 'string' ? sp.mijoz : '';
  const href = (changes: Record<string, string | number> = {}) => {
    const qp = new URLSearchParams();
    if (filter.q) qp.set('q', filter.q);
    if (filter.months) qp.set('oy', String(filter.months));
    if (filter.page > 1) qp.set('sahifa', String(filter.page));
    for (const [k, v] of Object.entries(changes)) {
      if (v) qp.set(k, String(v));
      else qp.delete(k);
    }
    return `/baza/xaridorlar${qp.size ? `?${qp}` : ''}`;
  };

  if (selected) {
    const [rows, latestOrder] = await db(me, (tx) =>
      Promise.all([customerHistory(tx, selected), latestCustomerPurchase(tx, selected)]),
    );
    return (
      <>
        <Link
          href={href()}
          className="inline-flex min-h-10 items-center gap-2 self-start text-sm text-subtle hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden /> Eski xaridorlar ro‘yxatiga qaytish
        </Link>
        {rows.length === 0 ? (
          <EmptyState title="Mijoz topilmadi">Mijoz ro‘yxatda yo‘q yoki sizga biriktirilmagan.</EmptyState>
        ) : (
          <>
            <PageHeader
              title={rows[0]!.full_name}
              subtitle={`${formatPhone(rows[0]!.phone_e164)} · oxirgi 50 tagacha murojaat`}
              actions={latestOrder && <ReactivateButton leadId={latestOrder.id} />}
            />
            <Card className="min-w-0">
              <h2 className="mb-2 text-base font-semibold">Murojaatlar tarixi</h2>
              <ul className="divide-y divide-line">
                {rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={`/lid/${row.id}?${new URLSearchParams({ from: 'xaridorlar', bq: filter.q, bo: filter.months ? String(filter.months) : '', bp: String(filter.page) })}`}
                      className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted"
                    >
                      <div className="min-w-0 break-words">
                        <div className="font-semibold">{row.product_name ?? 'Mahsulot belgilanmagan'}</div>
                        <div className="text-sm text-subtle">
                          {date(row.created_at)} · {row.pipeline === 'baza' ? 'Qayta sotuv' : row.source_name}
                          {row.order_total ? ` · ${money(row.order_total)}` : ''}
                        </div>
                      </div>
                      <StageBadge stage={row.stage} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </>
        )}
      </>
    );
  }

  const [{ rows, total, pages }, [tel]] = await db(me, (tx) =>
    Promise.all([
      listCustomers(tx, filter),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
    ]),
  );
  return (
    <>
      <PageHeader
        title="Eski xaridorlar"
        subtitle="Avval xarid qilgan mijozni topib, uning tarixidan qayta sotuvni boshlang."
        actions={
          <Link
            href="/baza"
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold hover:bg-muted"
          >
            <ArrowLeft className="size-4" aria-hidden /> Baza Kanbani
          </Link>
        }
      />
      <Card className="flex min-w-0 flex-wrap items-center justify-between gap-3 p-2">
        <Form
          action="/baza/xaridorlar"
          className="flex min-w-0 flex-1 items-center gap-2 max-md:basis-full max-md:flex-none"
        >
          {filter.months > 0 && <input type="hidden" name="oy" value={filter.months} />}
          <Input
            type="search"
            name="q"
            aria-label="Bazada qidirish"
            placeholder="Mijoz ismi yoki telefon raqami…"
            defaultValue={filter.q}
            maxLength={60}
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="outline">
            <Search className="size-4" aria-hidden /> <span className="max-sm:sr-only">Qidirish</span>
          </Button>
        </Form>
        <nav className="flex flex-wrap gap-1" aria-label="Oxirgi xariddan beri">
          {[
            [0, 'Hammasi'],
            [5, '5+ oy'],
            [6, '6+ oy'],
            [12, '12+ oy'],
          ].map(([key, title]) => {
            const current = filter.months === key;
            return (
              <Link
                key={title}
                href={href({ oy: Number(key), sahifa: 0 })}
                aria-current={current ? 'page' : undefined}
                className={cx(
                  'inline-flex min-h-10 items-center rounded-full px-4 text-sm font-semibold',
                  current ? 'bg-primary-soft text-primary-strong' : 'text-subtle hover:bg-muted',
                )}
              >
                {title}
              </Link>
            );
          })}
        </nav>
      </Card>
      <div className="flex items-center justify-between gap-3 text-sm text-subtle">
        <span>
          Jami: <b className="text-fg">{number(total)}</b> mijoz
        </span>
        {filter.q && (
          <Link href={href({ q: '', sahifa: 0 })} className="underline">
            Qidiruvni tozalash
          </Link>
        )}
      </div>
      {rows.length ? (
        <Card className="min-w-0 overflow-hidden p-0">
          {/* Phones: one block per client; the table is wider than the screen there. */}
          <ul aria-label="Eski xaridorlar ro‘yxati" className="divide-y divide-line md:hidden">
            {rows.map((row) => (
              <li key={row.customer_id} className="relative flex items-center gap-2 py-2.5 pr-2 pl-4 hover:bg-muted">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <Link
                    href={href({ mijoz: row.customer_id })}
                    className="font-semibold break-words after:absolute after:inset-0"
                  >
                    {row.full_name}
                  </Link>
                  <span className="text-[13px] whitespace-nowrap tabular-nums">{formatPhone(row.phone_e164)}</span>
                  <span className="text-xs text-subtle">
                    {[
                      row.region,
                      row.last_order && `oxirgi xarid ${date(row.last_order)}`,
                      row.deliveries ? `${number(row.deliveries)} marta, ${money(row.ltv)}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <a
                  href={dialHref(row.phone_e164, tel?.v ?? DEFAULT_DIAL)}
                  aria-label={`${row.full_name}ga qo‘ng‘iroq qilish`}
                  className={cx(ICON, 'relative size-11 bg-primary-soft text-primary-strong')}
                >
                  <Phone className="size-4" aria-hidden />
                </a>
                <CopyPhone
                  lead={row.lead_id}
                  phone={row.phone_e164}
                  name={row.full_name}
                  className={cx(ICON, 'relative size-11')}
                />
              </li>
            ))}
          </ul>
          <div className="overflow-x-auto max-md:hidden">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead className="bg-muted text-left text-xs text-subtle">
                <tr>
                  {['Mijoz', 'Telefon', 'Oxirgi xarid', 'Lidlar', 'Buyurtmalar', 'Olgan', 'Jami to‘lagan'].map((label) => (
                    <th
                      key={label}
                      scope="col"
                      className={cx('px-4 py-3 font-semibold', label === 'Jami to‘lagan' && 'text-right')}
                    >
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.customer_id} className="border-t border-line hover:bg-muted">
                    <td className="px-4 py-3">
                      <Link
                        href={href({ mijoz: row.customer_id })}
                        className="font-semibold text-primary-strong hover:underline"
                      >
                        {row.full_name}
                      </Link>
                      {row.region && <div className="text-xs text-subtle">{row.region}</div>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className="inline-flex items-center gap-1">
                        <span data-phone className="mr-1 text-[13px] tabular-nums">
                          {formatPhone(row.phone_e164)}
                        </span>
                        <a
                          href={dialHref(row.phone_e164, tel?.v ?? DEFAULT_DIAL)}
                          aria-label={`${row.full_name}ga qo‘ng‘iroq qilish`}
                          title="Qo‘ng‘iroq qilish"
                          className={ICON}
                        >
                          <Phone className="size-4" aria-hidden />
                        </a>
                        <CopyPhone lead={row.lead_id} phone={row.phone_e164} name={row.full_name} className={ICON} />
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs text-subtle">{row.last_order ? date(row.last_order) : '—'}</span>
                    </td>
                    <td className="px-4 py-3">{number(row.leads)}</td>
                    <td className="px-4 py-3">
                      {number(row.orders)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      {row.deliveries ? `${number(row.deliveries)} marta` : '—'}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums">
                      {row.deliveries ? money(row.ltv) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : (
        <EmptyState title="Mijoz topilmadi">
          <Database aria-hidden className="mx-auto mb-2 size-6" /> Qidiruv yoki filtrni o‘zgartiring.
        </EmptyState>
      )}
      {(pages > 1 || filter.page > 1) && (
        <nav aria-label="Baza sahifalari" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-subtle">
            {filter.page}-sahifa / {pages}
          </span>
          <div className="flex gap-2">
            {filter.page > 1 && (
              <Link
                className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line px-4 hover:bg-muted"
                href={href({ sahifa: Math.min(pages, filter.page - 1) })}
              >
                <ChevronLeft className="size-4" aria-hidden /> Oldingi
              </Link>
            )}
            {filter.page < pages && (
              <Link
                className="inline-flex min-h-10 items-center gap-1 rounded-full border border-line px-4 hover:bg-muted"
                href={href({ sahifa: filter.page + 1 })}
              >
                Keyingi <ChevronRight className="size-4" aria-hidden />
              </Link>
            )}
          </div>
        </nav>
      )}
    </>
  );
}
