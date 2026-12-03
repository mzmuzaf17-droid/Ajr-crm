import { ArrowLeft, ChevronLeft, ChevronRight, Database, Search } from 'lucide-react';
import Link from 'next/link';
import { Badge, Button, Card, EmptyState, Input, PageHeader, cx } from '@/components/ui';
import { baseFilter, customerHistory, listCustomers } from '@/features/customers/queries';
import { StageBadge } from '@/features/leads/stage-badge';
import { db, requireMe } from '@/lib/auth';
import { date, money, number } from '@/lib/format';

export const metadata = { title: 'Mijozlar bazasi' };
type SP = Record<string, string | string[] | undefined>;

export default async function CustomerBase({ searchParams }: { searchParams: Promise<SP> }) {
  const [me, sp] = await Promise.all([requireMe(), searchParams]);
  const filter = baseFilter(sp);
  const selected = typeof sp.mijoz === 'string' ? sp.mijoz : '';
  const href = (changes: Record<string, string | number> = {}) => {
    const qp = new URLSearchParams();
    if (filter.q) qp.set('q', filter.q);
    if (filter.onlyBuyers) qp.set('tur', 'xaridor');
    if (filter.page > 1) qp.set('sahifa', String(filter.page));
    for (const [k, v] of Object.entries(changes)) {
      if (v) qp.set(k, String(v));
      else qp.delete(k);
    }
    return `/baza${qp.size ? `?${qp}` : ''}`;
  };

  if (selected) {
    const rows = await db(me, (tx) => customerHistory(tx, selected));
    return (
      <>
        <Link
          href={href()}
          className="inline-flex min-h-10 items-center gap-2 self-start text-sm text-subtle hover:text-fg"
        >
          <ArrowLeft className="size-4" aria-hidden /> Bazaga qaytish
        </Link>
        {rows.length === 0 ? (
          <EmptyState title="Mijoz topilmadi">Mijoz ro‘yxatda yo‘q yoki sizga biriktirilmagan.</EmptyState>
        ) : (
          <>
            <PageHeader title={rows[0]!.full_name} subtitle={`${rows[0]!.phone_masked} · oxirgi 50 tagacha murojaat`} />
            <Card className="min-w-0">
              <h2 className="mb-2 text-base font-semibold">Murojaatlar tarixi</h2>
              <ul className="divide-y divide-line">
                {rows.map((row) => (
                  <li key={row.id}>
                    <Link
                      href={`/lid/${row.id}?${new URLSearchParams({ from: 'baza', bq: filter.q, bt: filter.onlyBuyers ? 'xaridor' : '', bp: String(filter.page) })}`}
                      className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted"
                    >
                      <div className="min-w-0 break-words">
                        <div className="font-semibold">{row.product_name ?? 'Mahsulot belgilanmagan'}</div>
                        <div className="text-sm text-subtle">
                          {date(row.created_at)} · {row.source_name}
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

  const { rows, total, pages } = await db(me, (tx) => listCustomers(tx, filter));
  return (
    <>
      <PageHeader
        title="Mijozlar bazasi"
        subtitle="Har bir mijoz bitta qator. Kartasidan eski murojaat va buyurtmalarni ko‘ring."
      />
      <Card className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <form action="/baza" className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:flex-nowrap">
          {filter.onlyBuyers && <input type="hidden" name="tur" value="xaridor" />}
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
        <nav className="flex flex-wrap gap-1" aria-label="Mijoz turi">
          {[
            ['', 'Hammasi'],
            ['xaridor', 'Xarid qilganlar'],
          ].map(([key, title]) => {
            const current = filter.onlyBuyers === Boolean(key);
            return (
              <Link
                key={title}
                href={href({ tur: key!, sahifa: 0 })}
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
            <table className="w-full min-w-[660px] border-collapse text-sm">
              <thead className="bg-muted text-left text-xs text-subtle">
                <tr>
                  {['Mijoz', 'Telefon', 'Oxirgi murojaat', 'Lidlar', 'Buyurtmalar'].map((label) => (
                    <th key={label} scope="col" className="px-4 py-3 font-semibold">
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
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{row.phone_masked}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StageBadge stage={row.stage} />
                        <span className="text-xs text-subtle">{date(row.updated)}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">{number(row.leads)}</td>
                    <td className="px-4 py-3">
                      <Badge>{number(row.orders)}</Badge>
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
