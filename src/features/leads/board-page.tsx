import { Download, Phone, Upload } from 'lucide-react';
import Link from 'next/link';
import { WorkspaceToolbar } from '@/components/workspace-toolbar';
import { Card, cx, EmptyState } from '@/components/ui';
import { BoardToolbar } from '@/features/leads/filters';
import { CopyPhone } from '@/features/leads/copy-phone';
import { DueChip, NoTaskChip } from '@/features/leads/due-chip';
import { Kanban } from '@/features/leads/kanban';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { AllCheck, BulkProvider, RowCheck } from '@/features/leads/bulk';
import {
  filterOptions,
  kanbanLeads,
  listLeads,
  listParams,
  parseFilter,
  QUEUE_LABELS,
  queueCounts,
  reasonCounts,
  type LeadQueue,
  type LeadRow,
  type Pipeline,
} from '@/features/leads/queries';
import { StageBadge } from '@/features/leads/stage-badge';
import { db, requireMe } from '@/lib/auth';
import { date, dueTone, money, number, oneLine, shortWhen, when } from '@/lib/format';
import { formatPhone } from '@/lib/phone';
import { LANES } from '@/lib/labels';
import { laneOf } from './stage-rules';

/** The Excel file follows these filters of the page. */
const EXPORT_KEYS = ['q', 'etap', 'manba', 'mahsulot', 'masul', 'sabab', 'dan', 'gacha', 'navbat'];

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
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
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

  const carried = listParams(sp);
  const cardHref = (id: string) => `/lid/${id}${carried.size ? `?${carried}` : ''}`;

  let body: React.ReactNode;
  let total = 0;
  if (view === 'kanban') {
    const byLane = by!;
    total = Object.values(byLane).reduce((s, c) => s + c.count, 0);
    const columns = LANES.filter((s) => !f.stage || s === f.stage).map((s) => ({
      stage: s,
      count: byLane[s].count,
      cards: byLane[s].rows.map((r) => ({
        id: r.id,
        stage: r.stage,
        stage_version: r.stage_version,
        full_name: r.full_name,
        phone: r.phone_e164,
        product_id: r.product_id,
        address: r.address,
        owner_name: r.owner_name,
        lost_reason: r.lost_reason,
        created_at: new Date(r.created_at).toISOString(),
        stage_changed_at: new Date(r.stage_changed_at).toISOString(),
        product_name: r.product_name,
        source_name: r.source_name,
        attempts: r.attempts,
        next_due: r.next_due ? new Date(r.next_due).toISOString() : null,
        order_total: r.order_total,
        order_approval: r.order_approval,
        order_delivery: r.order_delivery,
        order_return_reason: r.order_return_reason,
        order_done_at: r.order_done_at ? new Date(r.order_done_at).toISOString() : null,
        lane: r.lane,
        is_repeat: r.is_repeat,
        last_note: oneLine(r.last_note),
        dial: dialHref(r.phone_e164, dial),
      })),
    }));
    body = (
      <Kanban
        key={boardPath}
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
          <Card className="@container overflow-hidden">
            {/* Phones, tablets and a small laptop with the panel open: one block per lead. The table needs about 860 px,
                so there the stage and the next call were off the screen. */}
            <ul
              aria-label={baza ? 'Baza ro‘yxati' : 'Lidlar ro‘yxati'}
              className="divide-y divide-line @min-[860px]:hidden"
            >
              {rows.map((r) => (
                <li key={r.id} className="relative flex items-center gap-3 px-3 py-2.5 hover:bg-muted">
                  {selecting && (
                    <span className="relative z-10 shrink-0">
                      <RowCheck id={r.id} name={r.full_name} />
                    </span>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      {/* The whole row opens the lead; the buttons on the right sit on top. */}
                      <Link
                        href={cardHref(r.id)}
                        className="min-w-0 text-sm font-semibold break-words after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                      >
                        {r.full_name}
                      </Link>
                      {r.is_repeat && <RepeatTag />}
                    </span>
                    <span className="flex min-w-0 items-baseline gap-2 text-[13px] text-subtle">
                      <span className="whitespace-nowrap tabular-nums">{formatPhone(r.phone_e164)}</span>
                      {r.product_name && <span className="min-w-0 truncate max-sm:hidden">· {r.product_name}</span>}
                    </span>
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                      <StageBadge stage={laneOf(r)} />
                      <NextStep r={r} now={now} short />
                    </span>
                  </div>
                  <RowActions r={r} dial={dialHref(r.phone_e164, dial)} size="size-11" />
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto @min-[860px]:block">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b border-line text-left text-xs text-subtle">
                  <tr>
                    {selecting && (
                      <th className="w-10 pl-4">
                        <AllCheck />
                      </th>
                    )}
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Mijoz</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Telefon</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Mahsulot</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Manba</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Etap</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Keyingi qadam</th>
                    <th className="px-3 py-2.5 xl:px-4 font-semibold">Kelgan</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    return (
                      <tr key={r.id} className="group border-b border-line last:border-0 hover:bg-muted">
                        {selecting && (
                          <td className="w-10 pl-4">
                            <RowCheck id={r.id} name={r.full_name} />
                          </td>
                        )}
                        <td className="px-3 py-2.5 xl:px-4">
                          <Link href={cardHref(r.id)} className="font-semibold hover:text-primary">
                            {r.full_name}
                          </Link>
                          {r.is_repeat && (
                            <span className="ml-2">
                              <RepeatTag />
                            </span>
                          )}
                        </td>
                        <td className="py-0 pr-1 pl-3 xl:pr-2 xl:pl-4 text-[13px] whitespace-nowrap tabular-nums">
                          <span className="flex items-center gap-2">
                            {formatPhone(r.phone_e164)}
                            {/* Same as on a board card: shown on hover or keyboard focus, always on touch screens. */}
                            <span className="[@media(hover:hover)]:invisible [@media(hover:hover)]:group-focus-within:visible [@media(hover:hover)]:group-hover:visible">
                              <RowActions r={r} dial={dialHref(r.phone_e164, dial)} size="size-8" />
                            </span>
                          </span>
                        </td>
                        <td className="px-3 py-2.5 xl:px-4 @min-[1040px]:whitespace-nowrap">{r.product_name ?? '—'}</td>
                        <td className="px-3 py-2.5 xl:px-4 text-subtle @min-[1040px]:whitespace-nowrap">
                          {r.source_name}
                        </td>
                        <td className="px-3 py-2.5 xl:px-4">
                          <StageBadge stage={laneOf(r)} />
                          {r.order_total ? (
                            <span className="ml-2 text-xs font-semibold text-success">{money(r.order_total)}</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2.5 xl:px-4 whitespace-nowrap text-subtle">
                          <NextStep r={r} now={now} empty="—" />
                        </td>
                        <td className="px-3 py-2.5 xl:px-4 whitespace-nowrap text-subtle">{date(r.created_at)}</td>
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
                      className="rounded-full border border-line px-4 py-1.5 hover:bg-muted"
                      href={qs({ view: 'list', sahifa: page - 1 })}
                    >
                      Oldingi
                    </Link>
                  )}
                  {page < pages && (
                    <Link
                      className="rounded-full border border-line px-4 py-1.5 hover:bg-muted"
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
          'inline-flex min-h-7 items-center rounded-full border px-3 text-xs font-semibold',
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
              'inline-flex min-h-7 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold',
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
  const exportQs = new URLSearchParams(baza ? { oqim: 'baza' } : {});
  for (const k of EXPORT_KEYS) if (typeof sp[k] === 'string' && sp[k]) exportQs.set(k, sp[k]);
  const more =
    'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-line px-3.5 text-[13px] font-semibold hover:bg-muted';
  const extra = (baza || canAssign) && (
    <div className="flex flex-wrap gap-1.5">
      {baza && (
        <Link href="/baza/xaridorlar" className={more}>
          Eski xaridorlar
        </Link>
      )}
      {canAssign && !baza && (
        <Link href="/lidlar/import" className={more}>
          <Upload className="size-3.5" aria-hidden /> Import
        </Link>
      )}
      {canAssign && (
        <a
          href={`/api/eksport${exportQs.size ? `?${exportQs}` : ''}`}
          title="Filtr bo‘yicha ro‘yxat Excel faylda"
          className={more}
        >
          <Download className="size-3.5" aria-hidden /> Excel eksport
        </a>
      )}
    </div>
  );
  const keep = view === 'list' ? '?view=list' : '';

  return (
    <div className="flex min-w-0 flex-col">
      <WorkspaceToolbar>
        <BoardToolbar
          baza={baza}
          view={view}
          total={total}
          links={{
            lidlar: `/lidlar${keep}`,
            baza: `/baza${keep}`,
            kanban: qs({ view: 'kanban' }),
            list: qs({ view: 'list' }),
          }}
          sources={sources}
          products={products}
          operators={canAssign ? operators : undefined}
          reasons={reasons}
          selecting={selecting}
          queue={queue}
          queueLabel={f.queue ? QUEUE_LABELS[f.queue] : undefined}
          extra={extra}
        />
      </WorkspaceToolbar>
      {body}
    </div>
  );
}

function RepeatTag() {
  return (
    <span className="rounded bg-primary-soft px-1.5 text-xs font-semibold whitespace-nowrap text-primary-strong">
      eski
    </span>
  );
}

/** When to call next; a closed lead has no next call (its sum, if any, is shown instead on a phone). */
function NextStep({ r, now, empty, short }: { r: LeadRow; now: Date; empty?: string; short?: boolean }) {
  if (r.is_open && !r.next_due) return <NoTaskChip />;
  const tone = dueTone(r.next_due, now);
  if (tone !== 'none') {
    const full = when(r.next_due!, now);
    return <DueChip tone={tone} label={short ? shortWhen(r.next_due!, now) : full} title={full} />;
  }
  if (empty) return empty;
  return r.order_total ? <span className="font-semibold text-success">{money(r.order_total)}</span> : null;
}

function RowActions({ r, dial, size }: { r: LeadRow; dial: string; size: string }) {
  const action = cx(
    'relative z-10 flex shrink-0 items-center justify-center rounded-full text-subtle hover:bg-primary-soft hover:text-primary-strong focus-visible:outline-2 focus-visible:outline-primary',
    size,
  );
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <a href={dial} className={action} aria-label={`${r.full_name}ga qo‘ng‘iroq qilish`} title="Qo‘ng‘iroq qilish">
        <Phone className="size-4" aria-hidden />
      </a>
      <CopyPhone lead={r.id} phone={r.phone_e164} name={r.full_name} className={action} />
    </span>
  );
}
