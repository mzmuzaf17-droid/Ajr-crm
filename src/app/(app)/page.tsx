import Link from 'next/link';
import { cx } from '@/components/ui';
import { WorkspaceToolbar } from '@/components/workspace-toolbar';
import { loadHome } from '@/features/dashboard/home';
import {
  CallList,
  ExpectedList,
  PayCard,
  PlanCard,
  type CallRow,
  type ExpectedRow,
  type TeamPlan,
} from '@/features/dashboard/home-panels';
import { SalesChart } from '@/features/dashboard/sales-chart';
import { Stats, type Stat } from '@/features/dashboard/stats';
import { panel, smallItem, smallTrack } from '@/features/dashboard/styles';
import { loadRating, loadRooms, type RatingPeriod } from '@/features/rating/queries';
import { RankTable, type RankRow } from '@/features/rating/rating-table';
import { OrdersBlock } from '@/features/orders/home-block';
import { orderSummary } from '@/features/orders/queries';
import { DEFAULT_DIAL, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe, type Me } from '@/lib/auth';
import { date, local, money, number } from '@/lib/format';
import { periodRange } from '@/lib/period';

export const metadata = { title: 'Bosh ekran' };

const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];

function weekday(now: Date) {
  const l = local(now);
  return WEEKDAYS[new Date(Date.UTC(l.y, l.m, l.d)).getUTCDay()];
}

type Tab = 'umumiy' | 'reyting';

function Tabs({ active, phone }: { active: Tab; phone?: boolean }) {
  const tab = (key: Tab, label: string, href: string) => (
    <Link
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={cx(
        'flex h-9 items-center justify-center rounded-[18px] px-[15px] font-semibold whitespace-nowrap',
        phone && 'flex-1',
        active === key ? 'bg-primary text-primary-fg' : 'hover:text-primary-strong',
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Bosh ekran bo‘limlari"
      className={cx(
        'flex h-11 flex-none items-center gap-0.5 rounded-[22px] p-1',
        phone ? 'bg-n-strip shadow-n-strip md:hidden' : 'bg-muted max-md:hidden',
      )}
    >
      {tab('umumiy', 'Umumiy', '/')}
      {tab('reyting', 'Reyting', '/?tab=reyting')}
    </nav>
  );
}

/** The greeting and the tabs stand in the top row; on a phone the tabs are the first row of the page. */
function Frame({ me, tab, now, children }: { me: Me; tab: Tab; now: Date; children: React.ReactNode }) {
  return (
    <div className="nv @container min-w-0 text-sm leading-[1.45]">
      <WorkspaceToolbar>
        <div className="min-w-0 flex-none px-2 md:pr-2.5">
          <h1 className="text-[17px] leading-[22px] font-semibold whitespace-nowrap">
            Salom, {me.full_name.split(' ')[0]}
          </h1>
          <div className="text-[13px] leading-[18px] whitespace-nowrap text-subtle">
            {date(now)}, {weekday(now)}
          </div>
        </div>
        <Tabs active={tab} />
      </WorkspaceToolbar>
      <div
        className={cx(
          'flex flex-col gap-2 @min-[900px]:gap-3',
          // On a computer the whole page fits the window and the lists scroll inside; a low window scrolls as usual.
          '@min-[900px]:h-[max(calc(100dvh-6.25rem),46.25rem)]',
        )}
      >
        <Tabs active={tab} phone />
        {children}
      </div>
    </div>
  );
}

function rooms(n: number) {
  return `${number(n)} xonadan`;
}

async function RatingView({ me, period, byRoom, now }: { me: Me; period: RatingPeriod; byRoom: boolean; now: Date }) {
  const { people, all } = await db(me, async (tx) => {
    const [people, all] = await Promise.all([loadRating(tx, period), loadRooms(tx, period)]);
    return { people, all };
  });
  const mine = all.find((r) => r.is_mine);
  const myself = people.find((r) => r.is_me);
  const inRoom = me.role !== 'admin';
  const roomName = mine?.room ?? 'Xona';

  const href = (room: boolean, p: RatingPeriod) =>
    `/?tab=reyting${room ? '&kim=xonalar' : ''}${p === 'day' ? '&davr=bugun' : ''}`;
  const choice = (on: boolean, to: string, label: string) => (
    <Link href={to} aria-current={on ? 'page' : undefined} className={smallItem(on)} scroll={false}>
      {label}
    </Link>
  );

  const orders = all.reduce((s, r) => s + r.orders, 0);
  const total = all.reduce((s, r) => s + r.total, 0);
  const leader: Stat = {
    label: 'Birinchi o‘rinda',
    value: people[0]?.full_name ?? '—',
    sub: people[0] && `${number(people[0].orders)} ta zakaz`,
  };
  const stats: [Stat, Stat, Stat, Stat] = inRoom
    ? [
        { label: 'Mening xonam', value: mine?.room ?? '—', sub: mine?.rop ? `ROP ${mine.rop}` : undefined },
        myself
          ? { label: 'Xonada o‘rnim', value: `${myself.place}-o‘rin`, sub: `${number(people.length)} operatordan` }
          : leader,
        { label: 'Xona zakazlari', value: `${number(mine?.orders)} ta`, sub: money(mine?.total) },
        { label: 'Xonalar ichida', value: mine ? `${mine.place}-o‘rin` : '—', sub: rooms(all.length) },
      ]
    : [
        { label: 'Xonalar', value: `${number(all.length)} ta`, sub: `${number(people.length)} operator` },
        leader,
        { label: 'Hamma zakazlar', value: `${number(orders)} ta`, sub: money(total) },
        { label: 'Birinchi xona', value: all[0]?.room ?? '—', sub: all[0]?.rop ? `ROP ${all[0].rop}` : undefined },
      ];

  const rows: RankRow[] = byRoom
    ? all.map((r) => ({
        id: r.room_id,
        place: r.place,
        name: r.room,
        sub: [r.is_mine && 'Sizning xonangiz', r.rop && `ROP ${r.rop}`].filter(Boolean).join(', ') || undefined,
        orders: r.orders,
        total: r.total,
        progress: r.progress,
        mine: r.is_mine,
      }))
    : people.map((r) => ({
        id: r.user_id,
        place: r.place,
        name: r.full_name,
        sub: r.is_me ? 'Siz' : undefined,
        orders: r.orders,
        total: r.total,
        progress: r.progress,
        mine: r.is_me,
      }));

  return (
    <Frame me={me} tab="reyting" now={now}>
      <Stats label={period === 'day' ? 'Reyting, bugun' : 'Reyting, shu oy'} items={stats} />
      <section
        data-panel
        aria-labelledby="rating-title"
        className={cx(
          panel,
          'no-scrollbar min-h-0 flex-1 px-2 pt-3 pb-2.5 @min-[900px]:overflow-y-auto @min-[900px]:px-2.5',
        )}
      >
        <div className="flex flex-wrap items-center gap-2.5 px-1 pb-1 @min-[640px]:pl-3.5">
          <h2 id="rating-title" className="mr-auto text-[15px] leading-5 font-semibold max-md:w-full max-md:pl-2">
            {byRoom ? 'Xonalar reytingi' : inRoom ? `${roomName} reytingi` : 'Operatorlar reytingi'}
          </h2>
          <nav aria-label="Kimlar" className={smallTrack}>
            {choice(!byRoom, href(false, period), inRoom ? 'Mening xonam' : 'Operatorlar')}
            {choice(byRoom, href(true, period), 'Xonalar')}
          </nav>
          <nav aria-label="Reyting davri" className={smallTrack}>
            {choice(period === 'day', href(byRoom, 'day'), 'Bugun')}
            {choice(period === 'month', href(byRoom, 'month'), 'Shu oy')}
          </nav>
        </div>
        <RankTable rows={rows} who={byRoom ? 'Xona' : 'Operator'} plan={period === 'month'} />
      </section>
    </Frame>
  );
}

const CALLS = `t.bucket in ('overdue', 'today') and t.kind in ('call', 'retry', 'callback')`;

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const now = new Date();
  if (sp.tab === 'reyting')
    return (
      <RatingView me={me} period={sp.davr === 'bugun' ? 'day' : 'month'} byRoom={sp.kim === 'xonalar'} now={now} />
    );
  const operator = me.role === 'operator';
  // B1.5: the "Buyurtmalar" block, this month unless other days are chosen.
  const span = periodRange({
    dan: typeof sp.dan === 'string' ? sp.dan : undefined,
    gacha: typeof sp.gacha === 'string' ? sp.gacha : undefined,
  });
  const { home, calls, tally, expected, plan, dial, orders } = await db(me, async (tx) => {
    const [home, calls, [tally], expected, [plan], [tel], orders] = await Promise.all([
      loadHome(tx),
      tx.q<CallRow>(
        `select t.id, t.lead_id, l.full_name, l.phone_e164 as phone, l.stage, t.due_at
         from public.v_tasks t join public.v_leads l on l.id = t.lead_id
         where ${CALLS} order by t.due_at, t.id limit 30`,
      ),
      tx.q<{ n: number; late: number }>(
        `select count(*)::int as n, (count(*) filter (where t.bucket = 'overdue'))::int as late
         from public.v_tasks t join public.v_leads l on l.id = t.lead_id where ${CALLS}`,
      ),
      tx.q<ExpectedRow>(
        `select id, full_name, phone_e164 as phone, next_due from public.v_leads
         where pipeline = 'lidlar' and stage = 'almost' order by next_due nulls last, id limit 30`,
      ),
      operator
        ? Promise.resolve([])
        : tx.q<TeamPlan>(
            `with ps as (select public.plan_status(u.id) as s from public.users u where u.role = 'operator' and u.is_active)
             select coalesce(sum((s->>'plan')::bigint),0)::bigint as plan,
                    coalesce(sum((s->>'sold')::bigint),0)::bigint as sold,
                    coalesce(sum((s->>'sold_today')::bigint),0)::bigint as sold_today,
                    coalesce(sum((s->>'today_needed')::bigint),0)::bigint as today_needed from ps`,
          ),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
      orderSummary(tx, { from: span.from, to: span.to }),
    ]);
    return { home, calls, tally: tally!, expected, plan, dial: tel?.v ?? DEFAULT_DIAL, orders };
  });
  return (
    <Frame me={me} tab="umumiy" now={now}>
      <Stats
        label="Shu oy"
        items={[
          { label: 'Chiqargan zakaz', value: money(home.placed_sum), sub: `${number(home.placed_count)} ta` },
          { label: 'Tasdiqlangan zakaz', value: money(home.confirmed_sum), sub: `${number(home.confirmed_count)} ta` },
          {
            label: operator ? 'Olgan lidlar' : 'Kelgan lidlar',
            value: `${number(home.leads)} ta`,
            sub: `bugun ${number(home.leads_today)} ta yangi`,
          },
          {
            label: 'Kutilayotgan zakaz',
            value: `${number(home.expected)} ta`,
            sub: `bugun ${number(home.expected_today)} tasi`,
          },
        ]}
      />
      <div className="flex flex-col gap-2 @min-[900px]:grid @min-[900px]:h-[336px] @min-[900px]:flex-none @min-[900px]:grid-cols-[minmax(0,1fr)_340px] @min-[900px]:gap-3 @min-[1160px]:grid-cols-[minmax(0,1fr)_372px]">
        <SalesChart data={{ today: home.today, day: home.day, month: home.month, year: home.year }} />
        <div className="grid @max-[899px]:order-first">
          {home.pay ? (
            <PayCard pay={home.pay} />
          ) : (
            <PlanCard plan={plan!} title={me.role === 'rop' ? 'Xona rejasi' : 'Hamma xonalar rejasi'} />
          )}
        </div>
      </div>
      <div className="flex min-h-0 flex-col gap-2 @min-[900px]:grid @min-[900px]:flex-1 @min-[900px]:grid-cols-[minmax(0,1fr)_340px] @min-[900px]:gap-3 @min-[1160px]:grid-cols-[minmax(0,1fr)_372px]">
        <CallList rows={calls} count={tally.n} late={tally.late} now={now} dial={dial} />
        <ExpectedList rows={expected} count={home.expected} now={now} dial={dial} />
      </div>
      {/* B1.5: one strip at the bottom, so the first calls stay on a small laptop screen without a scroll (U34). */}
      <OrdersBlock sum={orders} from={span.from} to={span.to} custom={span.key === 'tanlov'} />
    </Frame>
  );
}
