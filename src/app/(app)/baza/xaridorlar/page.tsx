import { ArrowLeft, ChevronLeft, ChevronRight, Clock3, Database, PackageCheck, Search } from 'lucide-react';
import Link from 'next/link';
import { Badge, Button, Card, EmptyState, Input, PageHeader, cx } from '@/components/ui';
import { baseFilter, customerBaseContext, customerHistory, listCustomers } from '@/features/customers/queries';
import { ReactivateButton } from '@/features/customers/reactivate-button';
import { StageBadge } from '@/features/leads/stage-badge';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, when } from '@/lib/format';

export const metadata = { title: 'Eski xaridorlar' };
type SP = Record<string, string | string[] | undefined>;

export default async function CustomerBase({ searchParams }: { searchParams: Promise<SP> }) {
  const [me, sp] = await Promise.all([requireMe(), searchParams]);
  const filter = { ...baseFilter(sp), onlyBuyers: true };
  const now = new Date();
  const returnToDirectory = (id: string) =>
    `/lid/${id}?${new URLSearchParams({ from: 'xaridorlar', bq: filter.q, bo: filter.months ? String(filter.months) : '', bp: String(filter.page) })}`;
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
    const [rows, [overview]] = await db(me, (tx) =>
      Promise.all([customerHistory(tx, selected), customerBaseContext(tx, [selected])]),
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
              subtitle={`${rows[0]!.phone_masked} · oxirgi 50 tagacha murojaat`}
              actions={
                overview?.order_lead_id && !overview.followup_id && <ReactivateButton leadId={overview.order_lead_id} />
              }
            />
            {overview && (
              <div className="grid gap-3 sm:grid-cols-2" aria-label="Qayta sotuv holati" role="region">
                <Card className="min-w-0">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <PackageCheck className="size-4 text-primary-strong" aria-hidden /> Oxirgi tasdiqlangan buyurtma
                  </h2>
                  {overview.order_lead_id ? (
                    <>
                      <p className="mt-2 break-words font-semibold">
                        {overview.ordered_products ?? 'Mahsulot ko‘rsatilmagan'}
                      </p>
                      <p className="mt-1 text-sm text-subtle">
                        {overview.ordered_at ? date(overview.ordered_at) : 'Sana ko‘rsatilmagan'}
                        {overview.order_total ? ` · ${money(overview.order_total)}` : ''}
                      </p>
                      <p className="mt-2 text-xs text-subtle">Bu tasdiqlash sanasi, yetkazish sanasi emas.</p>
                      <Link
                        href={returnToDirectory(overview.order_lead_id)}
                        className="mt-2 inline-flex min-h-8 items-center text-xs font-semibold text-primary-strong hover:underline"
                      >
                        Buyurtma kartasini ochish
                      </Link>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-subtle">Tasdiqlangan buyurtma yo‘q.</p>
                  )}
                </Card>
                <Card className="min-w-0">
                  <h2 className="flex items-center gap-2 text-sm font-semibold">
                    <Clock3 className="size-4 text-primary-strong" aria-hidden /> Bazadagi keyingi qadam
                  </h2>
                  {overview.followup_id ? (
                    <>
                      <p className="mt-2">
                        {overview.followup_stage && <StageBadge stage={overview.followup_stage} />}
                      </p>
                      <p
                        className={cx(
                          'mt-1.5 text-sm',
                          overview.followup_due && new Date(overview.followup_due) < now
                            ? 'font-semibold text-danger'
                            : 'text-subtle',
                        )}
                      >
                        {overview.followup_due
                          ? `${new Date(overview.followup_due) < now ? 'Kechikkan: ' : ''}${when(overview.followup_due, now)}`
                          : 'Vazifa belgilanmagan'}
                      </p>
                      <Link
                        href={returnToDirectory(overview.followup_id)}
                        className="mt-2 inline-flex min-h-8 items-center text-xs font-semibold text-primary-strong hover:underline"
                      >
                        Baza kartasiga o‘tish
                      </Link>
                    </>
                  ) : (
                    <p className="mt-2 text-sm text-subtle">Bu mijoz uchun ochiq Baza kartasi yo‘q.</p>
                  )}
                </Card>
              </div>
            )}
            <Card className="min-w-0">
              <h2 className="mb-2 text-base font-semibold">Murojaatlar tarixi</h2>
              <ul className="divide-y divide-line">
                {rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={returnToDirectory(row.id)}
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

  const { rows, total, pages, contexts } = await db(me, async (tx) => {
    const list = await listCustomers(tx, filter);
    return {
      ...list,
      contexts: await customerBaseContext(
        tx,
        list.rows.map((r) => r.customer_id),
      ),
    };
  });
  const byCustomer = new Map(contexts.map((item) => [item.customer_id, item]));
  return (
    <>
      <PageHeader
        title="Eski xaridorlar"
        subtitle="Avval xarid qilgan mijozni topib, uning tarixidan qayta sotuvni boshlang."
        actions={
          <Link
            href="/baza"
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-semibold hover:bg-muted"
          >
            <ArrowLeft className="size-4" aria-hidden /> Baza Kanbani
          </Link>
        }
      />
      <Card className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <form action="/baza/xaridorlar" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
          {filter.months > 0 && <input type="hidden" name="oy" value={filter.months} />}
          <Input
            type="search"
            name="q"
            aria-label="Bazada qidirish"
            placeholder="Mijoz ismi yoki telefon raqami…"
            defaultValue={filter.q}
            maxLength={60}
            className="min-w-40 flex-1"
          />
          <Button type="submit" variant="outline">
            <Search className="size-4" aria-hidden /> Qidirish
          </Button>
        </form>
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
                  'inline-flex min-h-10 items-center rounded-lg px-3 text-sm font-semibold',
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
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-sm">
              <thead className="bg-muted text-left text-xs text-subtle">
                <tr>
                  {['Mijoz', 'Telefon', 'Oxirgi tasdiqlangan buyurtma', 'Lidlar', 'Buyurtmalar', 'Bazadagi holati'].map(
                    (label) => (
                      <th key={label} scope="col" className="px-4 py-3 font-semibold">
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const overview = byCustomer.get(row.customer_id);
                  return (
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
                      <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{row.phone_masked}</td>
                      <td className="px-4 py-3">
                        {overview?.ordered_products && (
                          <p className="max-w-56 break-words text-xs font-semibold">{overview.ordered_products}</p>
                        )}
                        <span className="text-xs text-subtle">{row.last_order ? date(row.last_order) : '—'}</span>
                      </td>
                      <td className="px-4 py-3">{number(row.leads)}</td>
                      <td className="px-4 py-3">
                        <Badge>{number(row.orders)}</Badge>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {overview?.followup_id ? (
                          <Link
                            href={returnToDirectory(overview.followup_id)}
                            className="inline-flex min-h-8 flex-col justify-center rounded-md font-semibold text-primary-strong hover:underline"
                          >
                            <span>Ochiq Baza kartasi</span>
                            {overview.followup_due && (
                              <span
                                className={cx(new Date(overview.followup_due) < now ? 'text-danger' : 'text-subtle')}
                              >
                                {new Date(overview.followup_due) < now ? 'Kechikkan · ' : ''}
                                {when(overview.followup_due, now)}
                              </span>
                            )}
                          </Link>
                        ) : (
                          <span className="text-subtle">Ochiq karta yo‘q</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line px-3 hover:bg-muted"
                href={href({ sahifa: Math.min(pages, filter.page - 1) })}
              >
                <ChevronLeft className="size-4" aria-hidden /> Oldingi
              </Link>
            )}
            {filter.page < pages && (
              <Link
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-line px-3 hover:bg-muted"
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
