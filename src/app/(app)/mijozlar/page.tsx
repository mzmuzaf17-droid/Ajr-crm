import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { Card, EmptyState, Input, Kpi, LinkButton, PageHeader, Select, buttonClass, cx } from '@/components/ui';
import { filterQuery, operatorList, type OperatorList } from '@/features/leads/filters';
import { KanbanBoard, type ColumnTotals } from '@/features/leads/kanban-board';
import { StageChip } from '@/features/leads/lead-chip';
import { SavedFilters, type SavedFilter } from '@/features/leads/saved-filters';
import { PresetChips } from '@/features/leads/preset-chips';
import { ArriveBanner } from '@/features/plan/arrive-banner';
import { PlanCard, RatingCard, type PlanProgress, type RatingRow } from '@/features/plan/plan-card';
import { TagChips } from '@/features/leads/tag-chips';
import type { LeadRow, LeadTag } from '@/features/leads/types';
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

type Stats = {
  attempts_today: number;
  orders_today: number;
  sum_today: number;
  pending_orders: number;
  active_leads: number;
};

export default async function MyLeadsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['operator']);
  const sp = await searchParams;
  const view = VIEWS.some((v) => v.id === sp.v) ? (sp.v as (typeof VIEWS)[number]['id']) : 'navbat';
  const page = Math.max(1, Number(sp.sahifa ?? 1) || 1);
  // Kanban and Ro'yxat share one filter (S18); the card's ‹ › reuse it through ?from= (AC-102).
  const list = operatorList({ ...sp, v: view === 'kanban' ? 'kanban' : 'royxat' });

  const data = await db(me, async (tx) => {
    const [stats] = await tx.q<Stats>('select * from public.v_operator_stats where operator_id = auth.uid()');
    // S21: plan, rating and today's arrival on the operator's home (AC-131..AC-133).
    const [plan] = await tx.q<PlanProgress>('select * from public.v_plan_progress where operator_id = auth.uid()');
    const rating = await tx.q<RatingRow>('select * from public.room_rating(null)');
    const [arrival] = await tx.q<{ arrived_at: Date | null; shift_start: string | null }>(
      `select (select arrived_at from public.v_attendance a where a.profile_id = auth.uid() and a.day = (now() at time zone 'Asia/Tashkent')::date) as arrived_at,
              (select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'start' as shift_start
       from public.profiles p where p.id = auth.uid()`,
    );
    const home = { plan: plan ?? null, rating, arrival: arrival ?? { arrived_at: null, shift_start: null } };
    if (view === 'navbat') {
      const rows = await tx.q<LeadRow>(
        'select * from public.v_queue where assigned_to = auth.uid() order by queue_group, queue_sort limit 200',
      );
      return { stats, rows, total: rows.length, totals: {}, options: null, home };
    }
    const options = {
      sources: await tx.q<{ id: string; name: string }>('select id, name from public.sources order by name'),
      tags: await tx.q<LeadTag>('select id, name, color from public.tags where is_active order by sort, name'),
      saved: await tx.q<SavedFilter>('select id, name, query from public.saved_filters order by name'),
    };
    if (view === 'kanban') {
      const rows = await tx.q<LeadRow>(
        `select v.* from public.v_leads v ${list.where} order by ${list.order} limit 400`,
        list.params,
      );
      // Column count and money over the whole filter (AC-103), from the same view.
      const sums = await tx.q<{ stage: Stage; n: number; sum: number }>(
        `select v.stage::text as stage, count(*)::int as n, coalesce(sum(v.deal_value), 0)::bigint as sum
         from public.v_leads v ${list.where} group by v.stage`,
        list.params,
      );
      const totals: ColumnTotals = Object.fromEntries(sums.map((r) => [r.stage, { n: r.n, sum: Number(r.sum) }]));
      return { stats, rows, total: rows.length, totals, options, home };
    }
    const rows = await tx.q<LeadRow>(
      `select v.* from public.v_leads v ${list.where} order by ${list.order} limit ${PAGE} offset ${(page - 1) * PAGE}`,
      list.params,
    );
    // "Jami" over the whole filter (AC-60), counted on the table (cheap), not the view.
    const [count] = await tx.q<{ n: number }>(
      `select count(*)::int as n from public.leads v ${list.where}`,
      list.params,
    );
    return { stats, rows, total: count?.n ?? 0, totals: {}, options, home };
  });

  const s = data.stats;
  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={15} />
      <PageHeader
        title={`Salom, ${me.full_name.split(' ')[0]}`}
        subtitle={
          me.work_status === 'working'
            ? 'Siz ishdasiz: yangi lidlar biriktirilishi mumkin'
            : 'Kun yopilgan: yangi lid biriktirilmaydi'
        }
        actions={<LinkButton href="/lid/yangi">+ Yangi lid</LinkButton>}
      />
      {!data.home.arrival.arrived_at && <ArriveBanner shiftStart={data.home.arrival.shift_start} />}
      {view === 'navbat' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <PlanCard p={data.home.plan} />
          <RatingCard rows={data.home.rating} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Bugun qo‘ng‘iroq urinishlari" value={s?.attempts_today ?? 0} />
        <Kpi label="Faol lidlar" value={s?.active_leads ?? 0} />
        <Kpi label="Tasdiq kutayotgan buyurtma" value={s?.pending_orders ?? 0} />
        <Kpi
          tone="dark"
          label="Bugun tasdiqlangan summa"
          value={money(s?.sum_today ?? 0)}
          hint={<span className="text-sidebar-fg">{s?.orders_today ?? 0} ta buyurtma</span>}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1 border-b border-line" role="tablist" aria-label="Ko‘rinish">
        {VIEWS.map((v) => (
          <Link
            key={v.id}
            role="tab"
            aria-selected={view === v.id}
            href={v.id === 'navbat' ? '/mijozlar?v=navbat' : `/mijozlar?${filterQuery(list.filter, { v: v.id })}`}
            className={cx(
              '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
              view === v.id ? 'border-primary text-fg' : 'border-transparent text-subtle hover:text-fg',
            )}
          >
            {v.label}
          </Link>
        ))}
      </div>

      {view === 'navbat' && <QueueView rows={data.rows} />}
      {view !== 'navbat' && data.options && <FilterBar list={list} options={data.options} />}
      {view === 'kanban' && <KanbanBoard rows={data.rows} totals={data.totals} from={list.query} />}
      {view === 'royxat' && <ListView rows={data.rows} total={data.total} page={page} list={list} />}
    </div>
  );
}

function reason(l: LeadRow): string {
  if (l.next_task_at && new Date(l.next_task_at) <= new Date()) {
    return `${TASK_LABEL[l.next_task_kind ?? 'callback']} vaqti keldi · ${when(l.next_task_at)}`;
  }
  if (l.stage === 'new') return `Yangi · ${duration(l.waiting_minutes ?? 0)} kutyapti`;
  if (l.is_red) return 'Keyingi qadam yo‘q';
  return l.next_task_at
    ? `${TASK_LABEL[l.next_task_kind ?? 'callback']} · ${when(l.next_task_at)}`
    : STAGE_LABEL[l.stage];
}

function QueueView({ rows }: { rows: LeadRow[] }) {
  if (rows.length === 0)
    return (
      <EmptyState title="Hozircha sizga biriktirilgan lid yo‘q">
        Ish boshqaruvchi biriktirganda shu yerda paydo bo‘ladi.
      </EmptyState>
    );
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
          {next.product_interest && (
            <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">
              {next.product_interest}
            </span>
          )}
          {next.is_returning && (
            <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-xs font-semibold text-[#92400E]">
              Eski mijoz
            </span>
          )}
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
                <span className={cx('w-56 text-right text-sm', l.is_red ? 'font-semibold text-danger' : 'text-subtle')}>
                  {reason(l)}
                </span>
              </Link>
            </li>
          ))}
          {rest.length === 0 && <li className="px-5 py-6 text-sm text-subtle">Navbatda boshqa lid yo‘q</li>}
        </ul>
      </Card>
    </div>
  );
}

type Options = { sources: { id: string; name: string }[]; tags: LeadTag[]; saved: SavedFilter[] };

/** Search and filters over the operator's own leads (S18, AC-100); a plain GET form, so the URL holds the filter. */
function FilterBar({ list, options }: { list: OperatorList; options: Options }) {
  const f = list.filter;
  const active = list.query !== `v=${list.view}`;
  return (
    <Card className="flex flex-wrap items-end gap-3 p-4">
      <div className="w-full">
        <PresetChips path="/mijozlar" filter={f} extra={{ v: list.view }} />
      </div>
      {/* SavedFilters has its own form, so it sits next to this one, not inside it. */}
      {/* key: a saved-filter link is a soft navigation; remount so the fields show the new filter. */}
      <form key={list.query} action="/mijozlar" className="flex flex-1 flex-wrap items-end gap-3">
        <input type="hidden" name="v" value={list.view} />
        {f.state && <input type="hidden" name="holat" value={f.state} />}
        {f.period && <input type="hidden" name="davr" value={f.period} />}
        <div className="flex min-w-56 flex-[2] flex-col gap-1">
          <label htmlFor="f-q" className="text-xs font-semibold text-subtle">
            Qidiruv
          </label>
          <Input
            id="f-q"
            name="q"
            type="search"
            defaultValue={f.q ?? ''}
            placeholder="Ism yoki to‘liq telefon raqami"
          />
        </div>
        {list.view === 'royxat' && (
          <div className="flex min-w-36 flex-1 flex-col gap-1">
            <label htmlFor="f-etap" className="text-xs font-semibold text-subtle">
              Etap
            </label>
            <Select id="f-etap" name="etap" defaultValue={f.stage ?? ''}>
              <option value="">Barcha etaplar</option>
              {STAGES.map((st) => (
                <option key={st} value={st}>
                  {STAGE_LABEL[st]}
                </option>
              ))}
            </Select>
          </div>
        )}
        <div className="flex min-w-48 flex-1 flex-col gap-1">
          <label htmlFor="f-manba" className="text-xs font-semibold text-subtle">
            Manba
          </label>
          <Select id="f-manba" name="manba" defaultValue={f.source ?? ''}>
            <option value="">Barcha manbalar</option>
            {options.sources.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex min-w-32 flex-1 flex-col gap-1">
          <label htmlFor="f-teg" className="text-xs font-semibold text-subtle">
            Teg
          </label>
          <Select id="f-teg" name="teg" defaultValue={f.tag ?? ''}>
            <option value="">Barcha teglar</option>
            {options.tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-dan" className="text-xs font-semibold text-subtle">
            Kelgan sana: dan
          </label>
          <Input id="f-dan" type="date" name="dan" defaultValue={f.from ?? ''} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="f-gacha" className="text-xs font-semibold text-subtle">
            gacha
          </label>
          <Input id="f-gacha" type="date" name="gacha" defaultValue={f.to ?? ''} />
        </div>
        <div className="flex gap-2">
          <button type="submit" className={buttonClass('primary')}>
            Filtrlash
          </button>
          {active && (
            <LinkButton href={`/mijozlar?v=${list.view}`} variant="ghost">
              Tozalash
            </LinkButton>
          )}
        </div>
      </form>
      <SavedFilters items={options.saved} current={list.query} />
    </Card>
  );
}

function ListView({ rows, total, page, list }: { rows: LeadRow[]; total: number; page: number; list: OperatorList }) {
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const from = encodeURIComponent(list.query);
  if (total === 0)
    return <EmptyState title="Bu filtr bo‘yicha lid topilmadi">Qidiruv so‘zini yoki filtrni o‘zgartiring.</EmptyState>;
  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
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
                    <Link href={`/lid/${l.id}?from=${from}`} className="font-semibold hover:underline">
                      {l.full_name ?? 'Ismsiz'}
                    </Link>
                    {l.tags.length > 0 && (
                      <span className="mt-1 block">
                        <TagChips tags={l.tags} />
                      </span>
                    )}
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
          Jami: <b data-testid="total">{total}</b>
        </span>
        <span className="flex items-center gap-2">
          {page > 1 && (
            <Link className="font-semibold text-primary-strong" href={`/mijozlar?${list.query}&sahifa=${page - 1}`}>
              ‹ Oldingi
            </Link>
          )}
          <span className="text-subtle">
            {page} / {pages}
          </span>
          {page < pages && (
            <Link className="font-semibold text-primary-strong" href={`/mijozlar?${list.query}&sahifa=${page + 1}`}>
              Keyingi ›
            </Link>
          )}
        </span>
      </div>
    </Card>
  );
}
