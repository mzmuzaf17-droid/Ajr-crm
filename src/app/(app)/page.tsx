import { BadgeCheck, ChartColumn, Handshake, ShoppingBag, UserPlus, Wallet } from 'lucide-react';
import Link from 'next/link';
import { cx } from '@/components/ui';
import { WorkspaceToolbar } from '@/components/workspace-toolbar';
import { Cards, type Card, type LinkCard } from '@/features/dashboard/cards';
import { compact, percent } from '@/features/dashboard/chart';
import { loadHome } from '@/features/dashboard/home';
import {
  CallList,
  ExpectedList,
  PayDetail,
  PlanDetail,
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
import { money, number } from '@/lib/format';
import { periodRange } from '@/lib/period';

export const metadata = { title: 'Bosh ekran' };

type Tab = 'umumiy' | 'reyting';

function Tabs({ active, phone }: { active: Tab; phone?: boolean }) {
  const tab = (key: Tab, label: string, href: string) => (
    <Link
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={cx(
        'flex h-9 items-center justify-center rounded-[18px] px-4 font-semibold whitespace-nowrap',
        phone && 'flex-1',
        active === key ? 'bg-n-strip text-primary-strong shadow-n-card dark:bg-n-on dark:shadow-none' : 'hover:text-primary-strong',
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav
      aria-label="Bosh ekran bo‘limlari"
      className={cx(
        'flex h-11 flex-none items-center gap-0.5 rounded-[22px] bg-n-glass p-1',
        phone ? 'md:hidden' : 'max-md:hidden',
      )}
    >
      {tab('umumiy', 'Umumiy', '/')}
      {tab('reyting', 'Reyting', '/?tab=reyting')}
    </nav>
  );
}

/** The tabs stand beside the greeting (HomeBar); on a phone they are the first row of the page. */
function Frame({ me, tab, children }: { me: Me; tab: Tab; children: React.ReactNode }) {
  return (
    <div className="nv @container min-w-0 text-sm leading-[1.45]">
      {/* The greeting on the screen is the search button; a page still needs its name. */}
      <h1 className="sr-only">Salom, {me.full_name.split(' ')[0]}</h1>
      <WorkspaceToolbar>
        <Tabs active={tab} />
      </WorkspaceToolbar>
      <div
        className={cx(
          'flex flex-col gap-2 @min-[900px]:gap-3',
          // On a computer the whole page fits the window and the lists scroll inside; a low window scrolls as usual.
          '@min-[900px]:h-[max(calc(100dvh-5.25rem-var(--page-end)),45.0625rem)]',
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

async function RatingView({ me, period, byRoom }: { me: Me; period: RatingPeriod; byRoom: boolean }) {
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
    <Frame me={me} tab="reyting">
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

const LABELS = {
  operator: ['Olgan lidlaringiz', 'Yozgan zakazlaringiz', 'ROP tasdiqlagani'],
  rop: ['Xona olgan lidlar', 'Xona yozgan zakazlar', 'Tasdiqlangan zakazlar'],
  admin: ['Kelgan lidlar', 'Yozilgan zakazlar', 'Tasdiqlangan zakazlar'],
} as const;

/** The number and "so‘m" apart: the word is smaller on a card. */
const sum = (n: number) => ({ value: number(n), unit: 'so‘m' });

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
    return <RatingView me={me} period={sp.davr === 'bugun' ? 'day' : 'month'} byRoom={sp.kim === 'xonalar'} />;
  const operator = me.role === 'operator';
  // B1.5: "Zakazlar qayerda", this month unless other days are chosen.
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
  const { days } = home.month;
  const main: Card = {
    tone: 'main',
    days: days.map((d) => d.ok_sum),
    ...(home.pay
      ? {
          icon: Wallet,
          label: 'Shu oy oyligim',
          ...sum(home.pay.total),
          note: `${compact(home.pay.bonus_amount)} fiksagacha ${money(home.pay.to_next_bonus)}`,
        }
      : {
          icon: ChartColumn,
          label: me.role === 'rop' ? 'Xona rejasi' : 'Hamma xonalar rejasi',
          ...(plan!.plan > 0
            ? {
                value: `${Math.round((100 * plan!.sold) / plan!.plan)}%`,
                note: plan!.sold < plan!.plan ? `rejagacha ${money(plan!.plan - plan!.sold)}` : 'reja bajarildi',
              }
            : { value: '—', note: 'reja hali qo‘yilmagan' }),
        }),
  };
  const names = LABELS[me.role === 'operator' || me.role === 'rop' ? me.role : 'admin'];
  const items: LinkCard[] = [
    {
      tone: 'lead',
      icon: UserPlus,
      label: names[0],
      value: number(home.leads),
      unit: 'ta',
      growth: percent(home.leads_before, home.leads),
      note: `bugun ${number(home.leads_today)} ta`,
      days: days.map((d) => d.leads),
      href: '/lidlar',
    },
    {
      tone: 'near',
      icon: Handshake,
      label: 'Olishga yaqin mijozlar',
      value: number(home.expected),
      unit: 'ta',
      note: home.expected_today ? `${number(home.expected_today)} tasi bugunga` : 'bugunga yo‘q',
      days: days.map((d) => d.near),
      href: '/lidlar?view=list&etap=almost',
    },
    {
      tone: 'order',
      icon: ShoppingBag,
      label: names[1],
      value: number(home.placed_count),
      unit: 'ta',
      growth: percent(home.placed_before, home.placed_count),
      note: `bugun ${number(home.placed_today)} ta`,
      days: days.map((d) => d.count),
      href: '/buyurtmalar',
    },
    {
      tone: 'ok',
      icon: BadgeCheck,
      label: names[2],
      value: number(home.confirmed_count),
      unit: 'ta',
      note: money(home.confirmed_sum),
      days: days.map((d) => d.ok_count),
      href: '/buyurtmalar',
    },
  ];
  const row =
    'flex flex-col gap-2 @min-[900px]:grid @min-[900px]:grid-cols-[minmax(0,1fr)_340px] @min-[900px]:gap-3 @min-[1160px]:grid-cols-[minmax(0,1fr)_372px]';
  return (
    <Frame me={me} tab="umumiy">
      <Cards main={main} detail={home.pay ? <PayDetail pay={home.pay} /> : <PlanDetail plan={plan!} />} items={items} />
      <div className={cx(row, '@min-[900px]:h-[330px] @min-[900px]:flex-none')}>
        <SalesChart data={{ today: home.today, day: home.day, month: home.month, year: home.year }} />
        <OrdersBlock sum={orders} from={span.from} to={span.to} custom={span.key === 'tanlov'} />
      </div>
      <div className={cx(row, 'min-h-0 @min-[900px]:flex-1')}>
        <CallList rows={calls} count={tally.n} late={tally.late} now={now} dial={dial} />
        <ExpectedList rows={expected} count={home.expected} now={now} dial={dial} />
      </div>
    </Frame>
  );
}
