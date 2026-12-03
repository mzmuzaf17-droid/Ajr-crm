import { KanbanSquare, List, Upload } from 'lucide-react';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { Card, cx, EmptyState, PageHeader } from '@/components/ui';
import { LeadFilters } from '@/features/leads/filters';
import { Kanban } from '@/features/leads/kanban';
import { collapsedCookie, parseCollapsed } from '@/features/leads/board-prefs';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { AllCheck, BulkProvider, RowCheck } from '@/features/leads/bulk';
import { filterOptions, kanbanLeads, listLeads, parseFilter, QUEUE_LABELS, queueCounts, reasonCounts, type LeadQueue, type Pipeline } from '@/features/leads/queries';
import { StageBadge } from '@/features/leads/stage-badge';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, when } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { STAGES } from '@/lib/labels';

export type SP = Record<string, string | string[] | undefined>;

export async function LeadBoard({ searchParams, pipeline }: { searchParams: Promise<SP>; pipeline: Pipeline }) {
  const baza = pipeline === 'baza';
  const boardPath = baza ? '/baza' : '/lidlar';
  const me = await requireMe();
  const sp = await searchParams;
  const view = sp.view === 'list' ? 'list' : 'kanban';
  const f = { ...parseFilter(sp), pipeline };
  const page = typeof sp.sahifa === 'string' && /^[1-9]\d{0,5}$/.test(sp.sahifa) ? Number(sp.sahifa) : 1;
  const selecting = view === 'list' && sp.tanlash === '1';
  const { sources, products, operators, by, list, reasons, dial, queues } = await db(me, async (tx) => {
    const [opts, by, list, reasons, [tel], queues] = await Promise.all([
      filterOptions(tx),
      view === 'kanban' ? kanbanLeads(tx, f) : null,
      view === 'list' ? listLeads(tx, f, page) : null,
      reasonCounts(tx, f),
      view === 'kanban'
        ? tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`)
        : Promise.resolve([] as { v: DialSettings | null }[]),
      queueCounts(tx, f),
    ]);
    return { ...opts, by, list, reasons, queues, dial: tel?.v ?? DEFAULT_DIAL };
  });
  const canAssign = me.role !== 'operator';
  const now = new Date();

  const qs = (extra: Record<string, string | number>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp))
      if (typeof v === 'string' && !['lid', 'do', 'dubl', 'sahifa', 'view'].includes(k)) p.set(k, v);
    for (const [k, v] of Object.entries(extra)) {
      if (v === '') p.delete(k);
      else p.set(k, String(v));
    }
    return `${boardPath}?${p}`;
  };

  const cardHref = (id: string) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(sp))
      if (typeof v === 'string' && ['q', 'etap', 'manba', 'mahsulot', 'masul', 'sabab', 'dan', 'gacha', 'view', 'sahifa', 'navbat'].includes(k))
        p.set(k, v);
    return `/lid/${id}${p.size ? `?${p}` : ''}`;
  };

  let body: React.ReactNode;
  let total = 0;
  if (view === 'kanban') {
    const byStage = by!;
    total = Object.values(byStage).reduce((s, c) => s + c.count, 0);
    const columns = STAGES.filter((s) => !f.stage || s === f.stage).map((s) => ({
      stage: s,
      count: byStage[s].count,
      cards: byStage[s].rows.map((r) => ({
        id: r.id,
        stage: r.stage,
        stage_version: r.stage_version,
        full_name: r.full_name,
        phone: r.phone_e164,
        product_id: r.product_id,
        address: r.address,
        owner_name: r.owner_name,
        created_at: new Date(r.created_at).toISOString(),
        product_name: r.product_name,
        source_name: r.source_name,
        attempts: r.attempts,
        next_due: r.next_due ? new Date(r.next_due).toISOString() : null,
        order_total: r.order_total,
        is_repeat: r.is_repeat,
        dial: dialHref(r.phone_e164, dial),
      })),
    }));
    const folded = parseCollapsed((await cookies()).get(collapsedCookie(boardPath))?.value);
    body = <Kanban boardPath={boardPath} columns={columns} isAdmin={me.role === 'admin'} products={products} collapsed={folded} />;
  } else {
    const { total: n, rows } = list!;
    total = n;
    const pages = Math.max(1, Math.ceil(n / 50));
    // BulkProvider stays mounted when the list empties, so "N ta lid berildi" survives the refresh.
    body = (
      <BulkProvider ids={rows.map((r) => r.id)} operators={canAssign ? operators : undefined}>
        {rows.length === 0 ? (
          <EmptyState title={baza ? "Bazadan karta topilmadi" : "Lid topilmadi"}>
            {baza ? "Filtrni o‘zgartiring yoki eski xaridor bilan qayta sotuvni boshlang." : "Filtrni o‘zgartiring yoki “Yangi lid” tugmasi bilan qo‘shing."}
          </EmptyState>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead className="border-b border-line bg-muted text-left text-xs text-subtle">
                  <tr>
                    {selecting && (
                      <th className="w-10 pl-4">
                        <AllCheck />
                      </th>
                    )}
                    <th className="px-4 py-2.5 font-semibold">Mijoz</th>
                    <th className="px-4 py-2.5 font-semibold">Telefon</th>
                    <th className="px-4 py-2.5 font-semibold">Mahsulot</th>
                    <th className="px-4 py-2.5 font-semibold">Manba</th>
                    <th className="px-4 py-2.5 font-semibold">Etap</th>
                    <th className="px-4 py-2.5 font-semibold">Keyingi qadam</th>
                    <th className="px-4 py-2.5 font-semibold">Kelgan</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const overdue = r.next_due && new Date(r.next_due) < now;
                    return (
                      <tr key={r.id} className="border-b border-line last:border-0 hover:bg-muted">
                        {selecting && (
                          <td className="w-10 pl-4">
                            <RowCheck id={r.id} name={r.full_name} />
                          </td>
                        )}
                        <td className="px-4 py-2.5">
                          <Link href={cardHref(r.id)} className="font-semibold hover:text-primary">
                            {r.full_name}
                          </Link>
                          {r.is_repeat && (
                            <span className="ml-2 rounded bg-primary-soft px-1.5 text-[11px] font-semibold text-primary-strong">
                              eski
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap">{formatPhone(r.phone_e164)}</td>
                        <td className="px-4 py-2.5">{r.product_name ?? '—'}</td>
                        <td className="px-4 py-2.5 text-subtle">{r.source_name}</td>
                        <td className="px-4 py-2.5">
                          <StageBadge stage={r.stage} />
                          {r.order_total ? (
                            <span className="ml-2 text-xs font-semibold text-success">{money(r.order_total)}</span>
                          ) : null}
                        </td>
                        <td className={cx('px-4 py-2.5', overdue ? 'font-semibold text-danger' : 'text-subtle')}>
                          {r.next_due ? when(r.next_due, now) : '—'}
                        </td>
                        <td className="px-4 py-2.5 text-subtle">{date(r.created_at)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <nav
                aria-label="Sahifalar"
                className="flex items-center justify-between border-t border-line px-4 py-2.5 text-sm"
              >
                <span className="text-subtle">
                  {page}-sahifa / {pages}
                </span>
                <span className="flex gap-2">
                  {page > 1 && (
                    <Link
                      className="rounded-lg border border-line px-3 py-1.5 hover:bg-muted"
                      href={qs({ view: 'list', sahifa: page - 1 })}
                    >
                      Oldingi
                    </Link>
                  )}
                  {page < pages && (
                    <Link
                      className="rounded-lg border border-line px-3 py-1.5 hover:bg-muted"
                      href={qs({ view: 'list', sahifa: page + 1 })}
                    >
                      Keyingi
                    </Link>
                  )}
                </span>
              </nav>
            )}
          </Card>
        )}
      </BulkProvider>
    );
  }

  return (
    <>
      <PageHeader
        title={baza ? "Baza" : "Lidlar"}
        subtitle={
          <>
            {baza && <>Eski mijozlar bilan qayta sotuv · </>}Jami: <b>{number(total)}</b> ta
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {baza && (
              <Link href="/baza/xaridorlar" className="flex min-h-10 items-center rounded-xl border border-line bg-card px-3 text-sm font-semibold hover:bg-muted">
                Eski xaridorlar
              </Link>
            )}
            {canAssign && !baza && (
              <>
                <Link
                  href="/lidlar/import"
                  className="flex min-h-10 items-center gap-2 rounded-xl border border-line bg-card px-3 text-sm font-semibold hover:bg-muted"
                >
                  <Upload className="size-4" aria-hidden /> Import
                </Link>
              </>
            )}
            <div className="flex rounded-xl border border-line bg-card p-1" role="group" aria-label="Ko‘rinish">
              <Link
                href={qs({ view: 'kanban' })}
                aria-current={view === 'kanban' ? 'page' : undefined}
                className={cx(
                  'flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold',
                  view === 'kanban' ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
                )}
              >
                <KanbanSquare className="size-4" aria-hidden /> Kanban
              </Link>
              <Link
                href={qs({ view: 'list' })}
                aria-current={view === 'list' ? 'page' : undefined}
                className={cx(
                  'flex min-h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold',
                  view === 'list' ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
                )}
              >
                <List className="size-4" aria-hidden /> Ro‘yxat
              </Link>
            </div>
          </div>
        }
      />
      <nav aria-label="Ish navbati" className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-semibold text-subtle">Ish navbati</span>
        <Link
          href={qs({ navbat: '', view })}
          aria-current={!f.queue ? 'page' : undefined}
          className={cx('inline-flex min-h-9 items-center rounded-lg border px-2.5 text-sm font-semibold',
            !f.queue ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card hover:bg-muted')}
        >
          Hammasi
        </Link>
        {(Object.keys(QUEUE_LABELS) as LeadQueue[]).filter((key) => canAssign || key !== 'biriktirilmagan').map((key) => (
          <Link
            key={key}
            href={qs({ navbat: key, view: 'list', tanlash: '' })}
            aria-current={f.queue === key ? 'page' : undefined}
            className={cx('inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-semibold',
              f.queue === key ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card hover:bg-muted')}
          >
            {QUEUE_LABELS[key]}
            <span className={cx('text-xs tabular-nums', key === 'kechikkan' && queues[key] > 0 ? 'text-danger' : 'text-subtle')}>
              {number(queues[key])}
            </span>
          </Link>
        ))}
      </nav>
      <LeadFilters
        sources={sources}
        products={products}
        operators={canAssign ? operators : undefined}
        reasons={reasons}
        selecting={selecting}
      />
      {body}
    </>
  );
}
