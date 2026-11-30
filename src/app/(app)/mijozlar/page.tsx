import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { Card, EmptyState, Kpi, LinkButton, PageHeader, cx } from '@/components/ui';
import { KanbanBoard } from '@/features/leads/kanban-board';
import { StageChip } from '@/features/leads/lead-chip';
import type { LeadRow } from '@/features/leads/types';
import { db, requireMe } from '@/lib/auth';
import { duration, money, when } from '@/lib/format';
import { LOST_LABEL, STAGE_LABEL, STAGES, TASK_LABEL, type Stage } from '@/lib/labels';

export const metadata = { title: 'Mijozlarim' };

const VIEWS = [
  { id: 'navbat', label: 'Navbat' },
  { id: 'kanban', label: 'Kanban' },
  { id: 'royxat', label: 'Ro‘yxat' },
] as const;
const PAGE = 25;

type Stats = { attempts_today: number; orders_today: number; sum_today: number; pending_orders: number; active_leads: number };

export default async function MyLeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe(['operator']);
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.id === sp.v) ? (sp.v as (typeof VIEWS)[number]['id']) : 'navbat';
  const stageFilter = STAGES.includes(sp.etap as Stage) ? (sp.etap as Stage) : null;
  const page = Math.max(1, Number(sp.sahifa ?? 1) || 1);

  const data = await db(me, async (tx) => {
    const [stats] = await tx.q<Stats>('select * from public.v_operator_stats where operator_id = auth.uid()');
    if (view === 'navbat') {
      const rows = await tx.q<LeadRow>('select * from public.v_queue where assigned_to = auth.uid() order by queue_group, queue_sort limit 200');
      return { stats, rows, total: rows.length };
    }
    if (view === 'kanban') {
      const rows = await tx.q<LeadRow>(
        `select * from public.v_leads where assigned_to = auth.uid() and (is_open or closed_at > now() - interval '7 days')
         order by coalesce(next_task_at, last_activity_at) limit 400`,
      );
      return { stats, rows, total: rows.length };
    }
    const rows = await tx.q<LeadRow>(
      `select * from public.v_leads
       where assigned_to = auth.uid() and ($1::text is null or stage::text = $1)
       order by is_open desc, next_task_at nulls last, last_activity_at desc
       limit $2 offset $3`,
      [stageFilter, PAGE, (page - 1) * PAGE],
    );
    // "Jami" over the whole filter (AC-60), counted on the table (cheap), not the view.
    const [count] = await tx.q<{ n: number }>(
      'select count(*)::int as n from public.leads where assigned_to = auth.uid() and ($1::text is null or stage::text = $1)',
      [stageFilter],
    );
    return { stats, rows, total: count?.n ?? 0 };
  });

  const s = data.stats;
  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={15} />
      <PageHeader
        title={`Salom, ${me.full_name.split(' ')[0]}`}
        subtitle={me.work_status === 'working' ? 'Siz ishdasiz: yangi lidlar biriktirilishi mumkin' : 'Kun yopilgan: yangi lid biriktirilmaydi'}
        actions={<LinkButton href="/lid/yangi">+ Yangi lid</LinkButton>}
      />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Bugun qo‘ng‘iroq urinishlari" value={s?.attempts_today ?? 0} />
        <Kpi label="Faol lidlar" value={s?.active_leads ?? 0} />
        <Kpi label="Tasdiq kutayotgan buyurtma" value={s?.pending_orders ?? 0} />
        <Kpi tone="dark" label="Bugun tasdiqlangan summa" value={money(s?.sum_today ?? 0)} hint={<span className="text-sidebar-fg">{s?.orders_today ?? 0} ta buyurtma</span>} />
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-line" role="tablist" aria-label="Ko‘rinish">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            href={`/mijozlar?v=${v.id}`}
            className={cx('-mb-px border-b-2 px-3 py-2 text-sm font-semibold', view === v.id ? 'border-primary text-fg' : 'border-transparent text-subtle hover:text-fg')}
          >
            {v.label}
          </Link>
        ))}
      </div>

      {view === 'navbat' && <QueueView rows={data.rows} />}
      {view === 'kanban' && <KanbanBoard rows={data.rows} />}
      {view === 'royxat' && <ListView rows={data.rows} total={data.total} page={page} stage={stageFilter} />}
    </div>
  );
}

function reason(l: LeadRow): string {
  if (l.next_task_at && new Date(l.next_task_at) <= new Date()) {
    return `${TASK_LABEL[l.next_task_kind ?? 'callback']} vaqti keldi · ${when(l.next_task_at)}`;
  }
  if (l.stage === 'new') return `Yangi · ${duration(l.waiting_minutes ?? 0)} kutyapti`;
  if (l.is_red) return 'Keyingi qadam yo‘q';
  return l.next_task_at ? `${TASK_LABEL[l.next_task_kind ?? 'callback']} · ${when(l.next_task_at)}` : STAGE_LABEL[l.stage];
}

function QueueView({ rows }: { rows: LeadRow[] }) {
  if (rows.length === 0)
    return <EmptyState title="Hozircha sizga biriktirilgan lid yo‘q">Ish boshqaruvchi biriktirganda shu yerda paydo bo‘ladi.</EmptyState>;
  const [next, ...rest] = rows as [LeadRow, ...LeadRow[]];
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(320px,420px)_1fr]">
      <Card className="flex flex-col gap-3 border-2 border-primary p-5">
        <p className="text-xs font-bold tracking-wide text-primary-strong uppercase">Keyingi lid</p>
        <div>
          <p className="text-xl font-bold">{next.full_name ?? 'Ismsiz'}</p>
          <p className="text-subtle">{next.phone_masked}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <StageChip stage={next.stage} />
          {next.product_interest && <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">{next.product_interest}</span>}
          {next.is_returning && <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E]">Eski mijoz</span>}
        </div>
        <p className={cx('text-sm font-semibold', next.is_red ? 'text-danger' : 'text-fg')}>{reason(next)}</p>
        <LinkButton href={`/lid/${next.id}`} size="lg">
          Ochish
        </LinkButton>
      </Card>
      <Card>
        <ul className="divide-y divide-line">
          {rest.map((l) => (
            <li key={l.id}>
              <Link href={`/lid/${l.id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-muted">
                <span className="min-w-40 flex-1">
                  <span className="block font-semibold">{l.full_name ?? 'Ismsiz'}</span>
                  <span className="block text-xs text-subtle">{l.phone_masked}</span>
                </span>
                <StageChip stage={l.stage} />
                <span className={cx('w-56 text-right text-sm', l.is_red ? 'font-semibold text-danger' : 'text-subtle')}>{reason(l)}</span>
              </Link>
            </li>
          ))}
          {rest.length === 0 && <li className="px-5 py-6 text-sm text-subtle">Navbatda boshqa lid yo‘q</li>}
        </ul>
      </Card>
    </div>
  );
}

function ListView({ rows, total, page, stage }: { rows: LeadRow[]; total: number; page: number; stage: Stage | null }) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap gap-2 px-5 pt-4">
        <Link href="/mijozlar?v=royxat" className={cx('rounded-full px-3 py-1 text-sm font-semibold', !stage ? 'bg-primary text-white' : 'bg-muted text-subtle')}>
          Hammasi
        </Link>
        {STAGES.map((st) => (
          <Link
            key={st}
            href={`/mijozlar?v=royxat&etap=${st}`}
            className={cx('rounded-full px-3 py-1 text-sm font-semibold', stage === st ? 'bg-primary text-white' : 'bg-muted text-subtle')}
          >
            {STAGE_LABEL[st]}
          </Link>
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="mt-3 w-full min-w-[820px] text-sm">
          <thead className="bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-5 py-2 font-semibold">Mijoz</th>
              <th className="px-3 py-2 font-semibold">Telefon</th>
              <th className="px-3 py-2 font-semibold">Etap</th>
              <th className="px-3 py-2 font-semibold">Keyingi qadam</th>
              <th className="px-3 py-2 font-semibold">Mahsulot</th>
              <th className="px-3 py-2 font-semibold">Manba</th>
              <th className="px-3 py-2 font-semibold">Keldi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((l) => {
              const late = l.next_task_at && new Date(l.next_task_at) < new Date();
              return (
                <tr key={l.id} className={cx('hover:bg-muted', (late || l.is_red) && 'bg-[#FEF2F2] dark:bg-[#3b1111]')}>
                  <td className="px-5 py-2.5">
                    <Link href={`/lid/${l.id}`} className="font-semibold hover:underline">
                      {l.full_name ?? 'Ismsiz'}
                    </Link>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-subtle">{l.phone_masked}</td>
                  <td className="px-3 py-2.5">
                    <StageChip stage={l.stage} lostLabel={l.lost_kind ? LOST_LABEL[l.lost_kind] : null} />
                  </td>
                  <td className={cx('px-3 py-2.5 whitespace-nowrap', l.is_red && 'font-semibold text-danger')}>
                    {l.is_red ? 'Keyingi qadam yo‘q' : l.next_task_at ? when(l.next_task_at) : '—'}
                  </td>
                  <td className="px-3 py-2.5">{l.items_label || l.product_interest || '—'}</td>
                  <td className="px-3 py-2.5 text-subtle">{l.source_name ?? '—'}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-subtle">{when(l.created_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm">
        <span>
          Jami: <b>{total}</b>
        </span>
        <span className="flex items-center gap-2">
          {page > 1 && (
            <Link className="font-semibold text-primary-strong" href={`/mijozlar?v=royxat${stage ? `&etap=${stage}` : ''}&sahifa=${page - 1}`}>
              ‹ Oldingi
            </Link>
          )}
          <span className="text-subtle">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link className="font-semibold text-primary-strong" href={`/mijozlar?v=royxat${stage ? `&etap=${stage}` : ''}&sahifa=${page + 1}`}>
              Keyingi ›
            </Link>
          )}
        </span>
      </div>
    </Card>
  );
}
