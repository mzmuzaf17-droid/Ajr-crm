import { KanbanSquare, List, Upload } from 'lucide-react';
import Link from 'next/link';
import { WorkspaceToolbar } from '@/components/workspace-toolbar';
import { Card, cx, EmptyState } from '@/components/ui';
import { LeadFilters } from '@/features/leads/filters';
import { Kanban } from '@/features/leads/kanban';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { AllCheck, BulkProvider, RowCheck } from '@/features/leads/bulk';
import {
  filterOptions,
  kanbanLeads,
  listLeads,
  parseFilter,
  QUEUE_LABELS,
  queueCounts,
  reasonCounts,
  type LeadQueue,
  type Pipeline,
} from '@/features/leads/queries';
import { StageBadge } from '@/features/leads/stage-badge';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, oneLine, when } from '@/lib/format';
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
  const { sources, products, operators, by, list, reasons, dial, queues, views } = await db(me, async (tx) => {
    const [opts, by, list, reasons, [tel], queues, views] = await Promise.all([
      filterOptions(tx),
      view === 'kanban' ? kanbanLeads(tx, f) : null,
      view === 'list' ? listLeads(tx, f, page) : null,
      reasonCounts(tx, f),
      view === 'kanban'
        ? tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`)
        : Promise.resolve([] as { v: DialSettings | null }[]),
      queueCounts(tx, f),
      tx.q<{ id: string; name: string; query: string }>(
        'select id, name, query from public.saved_views where path = $1 order by name',
        [boardPath],
      ),
    ]);
    return { ...opts, by, list, reasons, queues, views, dial: tel?.v ?? DEFAULT_DIAL };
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
      if (
        typeof v === 'string' &&
        ['q', 'etap', 'manba', 'mahsulot', 'masul', 'sabab', 'dan', 'gacha', 'view', 'sahifa', 'navbat'].includes(k)
      )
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
        lost_reason: r.lost_reason,
        reason_name: r.loss_reason_name,
        created_at: new Date(r.created_at).toISOString(),
        product_name: r.product_name,
        source_name: r.source_name,
        attempts: r.attempts,
        next_due: r.next_due ? new Date(r.next_due).toISOString() : null,
        order_total: r.order_total,
        is_repeat: r.is_repeat,
        last_note: oneLine(r.last_note),
        dial: dialHref(r.phone_e164, dial),
      })),
    }));
    body = (
      <Kanban
        boardPath={boardPath}
        columns={columns}
        isAdmin={me.role === 'admin'}
        products={products}
        showOwner={me.role !== 'operator'}
      />
    );
  } else {
    const { total: n, rows } = list!;
    total = n;
    const pages = Math.max(1, Math.ceil(n / 50));
    // BulkProvider stays mounted when the list empties, so "N ta lid berildi" survives the refresh.
    body = (
      <BulkProvider ids={rows.map((r) => r.id)} operators={canAssign ? operators : undefined}>
        {rows.length === 0 ? (
          <EmptyState title={baza ? 'Bazadan karta topilmadi' : 'Lid topilmadi'}>
            {baza
              ? 'Filtrni o‘zgartiring yoki eski xaridor bilan qayta sotuvni boshlang.'
              : 'Filtrni o‘zgartiring yoki “Yangi lid” tugmasi bilan qo‘shing.'}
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
                            <span className="ml-2 rounded bg-primary-soft px-1.5 text-xs font-semibold text-primary-strong">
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

  const queue = (
    <nav aria-label="Ish navbati" className="flex flex-wrap gap-1.5">
      <Link
        href={qs({ navbat: '', view })}
        aria-current={!f.queue ? 'page' : undefined}
        className={cx(
          'inline-flex min-h-7 items-center rounded-lg border px-2 text-xs font-semibold',
          !f.queue ? 'border-primary bg-primary-soft text-primary-strong' : 'border-line bg-card hover:bg-muted',
        )}
      >
        Hammasi
      </Link>
      {(Object.keys(QUEUE_LABELS) as LeadQueue[])
        .filter((key) => canAssign || key !== 'biriktirilmagan')
        .map((key) => (
          <Link
            key={key}
            href={qs({ navbat: key, view: 'list', tanlash: '' })}
            aria-current={f.queue === key ? 'page' : undefined}
            className={cx(
              'inline-flex min-h-7 items-center gap-1.5 rounded-lg border px-2 text-xs font-semibold',
              f.queue === key
                ? 'border-primary bg-primary-soft text-primary-strong'
                : 'border-line bg-card hover:bg-muted',
            )}
          >
            {QUEUE_LABELS[key]}
            <span
              className={cx(
                'text-xs tabular-nums',
                key === 'kechikkan' && queues[key] > 0 ? 'text-danger' : 'text-subtle',
              )}
            >
              {number(queues[key])}
            </span>
          </Link>
        ))}
    </nav>
  );
  const extra = baza ? (
    <Link
      href="/baza/xaridorlar"
      className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-line bg-card px-2.5 text-xs font-semibold hover:bg-muted"
    >
      Eski xaridorlar
    </Link>
  ) : canAssign && me.perms.includes('import') ? (
    <Link
      href="/lidlar/import"
      className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg border border-line bg-card px-2.5 text-xs font-semibold hover:bg-muted"
    >
      <Upload className="size-3.5" aria-hidden /> Import
    </Link>
  ) : null;

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <WorkspaceToolbar>
        <div className="ajr-kanban-toolbar flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
          <div className="flex shrink-0 items-center gap-1.5">
            <h1 className="text-base leading-tight font-bold">{baza ? 'Baza' : 'Lidlar'}</h1>
            <span data-board-total className="whitespace-nowrap text-xs text-subtle">
              {number(total)} ta
            </span>
          </div>
          <div
            role="group"
            aria-label="Ko‘rinish"
            className="flex shrink-0 rounded-lg border border-line bg-card p-0.5"
          >
            <Link
              href={qs({ view: 'kanban' })}
              aria-current={view === 'kanban' ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold',
                view === 'kanban' ? 'bg-primary-soft text-primary-strong' : 'text-subtle hover:bg-muted',
              )}
            >
              <KanbanSquare className="size-3.5" aria-hidden /> Kanban
            </Link>
            <Link
              href={qs({ view: 'list' })}
              aria-current={view === 'list' ? 'page' : undefined}
              className={cx(
                'inline-flex min-h-8 items-center gap-1.5 rounded-md px-2 text-xs font-semibold',
                view === 'list' ? 'bg-primary-soft text-primary-strong' : 'text-subtle hover:bg-muted',
              )}
            >
              <List className="size-3.5" aria-hidden /> Ro‘yxat
            </Link>
          </div>
          <div className="min-w-0 flex-1 basis-full min-[620px]:basis-44">
            <LeadFilters
              sources={sources}
              products={products}
              operators={canAssign ? operators : undefined}
              reasons={reasons}
              selecting={selecting}
              isList={view === 'list'}
              queue={queue}
              queueLabel={f.queue ? QUEUE_LABELS[f.queue] : undefined}
              extra={extra}
              views={views}
            />
          </div>
        </div>
      </WorkspaceToolbar>
      {body}
    </div>
  );
}
