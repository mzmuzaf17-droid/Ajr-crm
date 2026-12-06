import Link from 'next/link';
import { Card, cx, PageHeader } from '@/components/ui';
import { CallQueue, MonthlyPanels, type CallItem } from '@/features/dashboard/monthly-panels';
import { loadMonthlyDashboard } from '@/features/dashboard/monthly';
import { loadRating, type RatingPeriod } from '@/features/rating/queries';
import { RatingTable } from '@/features/rating/rating-table';
import { db, requireMe, type Me } from '@/lib/auth';
import { money, pct } from '@/lib/format';
import { isDemo } from '@/lib/db';

export const metadata = { title: 'Dashboard' };

const MONTHS = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
];

interface Plan {
  plan: number;
  sold: number;
  sold_today: number;
  today_needed: number;
}

const firstName = (me: Me) => me.full_name.split(' ')[0];

function Tabs({ active }: { active: 'umumiy' | 'reyting' }) {
  const tab = (key: 'umumiy' | 'reyting', label: string, href: string) => (
    <Link
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={cx(
        'flex min-h-9 items-center rounded-lg px-4 text-sm font-semibold',
        active === key ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
      )}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Dashboard bo‘limlari" className="flex rounded-xl border border-line bg-card p-1">
      {tab('umumiy', 'Umumiy', '/')}
      {tab('reyting', 'Reyting', '/?tab=reyting')}
    </nav>
  );
}

async function RatingView({ me, period }: { me: Me; period: RatingPeriod }) {
  const rows = await db(me, (tx) => loadRating(tx, period));
  const mine = rows.find((r) => r.is_me);
  const periodLink = (key: RatingPeriod, label: string) => (
    <Link
      href={`/?tab=reyting&davr=${key === 'day' ? 'bugun' : 'oy'}`}
      aria-current={period === key ? 'page' : undefined}
      className={cx(
        'flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold',
        period === key ? 'bg-primary-soft text-primary-strong' : 'text-subtle hover:bg-muted',
      )}
    >
      {label}
    </Link>
  );
  return (
    <>
      <PageHeader
        title={`Salom, ${firstName(me)}!`}
        subtitle="Xona reytingi: kim ko‘p zakaz qildi"
        actions={<Tabs active="reyting" />}
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-4 pb-3">
          <div>
            <h2 className="text-[15px] font-bold">{period === 'day' ? 'Bugungi reyting' : 'Shu oy reytingi'}</h2>
            <p className="text-xs text-subtle">
              Tasdiqlangan zakazlar soni bo‘yicha; teng bo‘lsa — summasi katta oldinda.
              {mine && (
                <>
                  {' '}
                  Siz: <b className="text-fg">{mine.place}-o‘rin</b>
                </>
              )}
            </p>
          </div>
          <nav aria-label="Reyting davri" className="flex rounded-xl border border-line p-1">
            {periodLink('day', 'Bugun')}
            {periodLink('month', 'Shu oy')}
          </nav>
        </div>
        <RatingTable rows={rows} period={period} />
      </Card>
    </>
  );
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  if (sp.tab === 'reyting') return <RatingView me={me} period={sp.davr === 'oy' ? 'month' : 'day'} />;
  const now = new Date();
  const { metrics, calls, plan, pay } = await db(me, async (tx) => {
    const [metrics, calls, [plan], [pay]] = await Promise.all([
      loadMonthlyDashboard(tx, isDemo, now),
      tx.q<CallItem>(
        `select id, kind, due_at, bucket, full_name
         from public.v_tasks where bucket in ('overdue', 'today') and kind in ('call','retry','callback')
         order by due_at, id limit 5`,
      ),
      tx.q<Plan>(
        `with ps as (select public.plan_status(u.id) as s from public.users u
           where u.role = 'operator' and u.is_active and (public.current_app_role() <> 'operator' or u.id = auth.uid()))
         select coalesce(sum((s->>'plan')::bigint),0)::bigint as plan,
                coalesce(sum((s->>'sold')::bigint),0)::bigint as sold,
                coalesce(sum((s->>'sold_today')::bigint),0)::bigint as sold_today,
                coalesce(sum((s->>'today_needed')::bigint),0)::bigint as today_needed from ps`,
      ),
      me.role === 'operator'
        ? tx.q<{ total: number }>(`select (public.dashboard()->'pay'->>'total')::bigint as total`)
        : Promise.resolve([]),
    ]);
    return { metrics, calls, plan: plan!, pay };
  });
  const month = MONTHS[Number(metrics.month.slice(5, 7)) - 1];
  const operator = me.role === 'operator';
  const progress = plan.plan > 0 ? Math.min(100, Math.round((100 * plan.sold) / plan.plan)) : 0;
  return (
    <div className="ajr-report-dashboard flex min-w-0 flex-col gap-3 rounded-2xl p-1 sm:p-3">
      <PageHeader
        title={`Salom, ${firstName(me)}!`}
        subtitle={`${month} oyi · Toshkent vaqti`}
        actions={<Tabs active="umumiy" />}
      />
      <MonthlyPanels data={metrics} demo={isDemo} />
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <CallQueue tasks={calls} now={now} />
        <section className="ajr-dashboard-panel min-w-0 p-4" aria-labelledby="summary-plan-title">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h2 id="summary-plan-title" className="text-base font-bold">
              {operator ? 'Mening rejam' : me.role === 'rop' ? 'Xona rejasi' : 'Barcha xonalar rejasi'}
            </h2>
            <Link href={operator ? '/profil' : '/xona'} className="text-xs font-semibold text-primary hover:underline">
              {operator ? 'Batafsil' : 'Rejani boshqarish'}
            </Link>
          </div>
          {plan.plan > 0 ? (
            <>
              <p className="my-2 text-sm">
                <b>{money(plan.sold)}</b>{' '}
                <span className="text-subtle">
                  / {money(plan.plan)} · {pct(plan.sold, plan.plan)}
                </span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                <div className="h-full rounded-full bg-primary" style={{ width: `${progress}%` }} />
              </div>
              <p className="mt-2 text-xs text-subtle">
                Bugun: {money(plan.today_needed)} sotish kerak · {money(plan.sold_today)} sotildi
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-subtle">Shu oy uchun reja hali qo‘yilmagan.</p>
          )}
          {operator && pay && (
            <p className="mt-3 border-t border-line pt-2 text-xs text-subtle">
              Mening oyligim: <b>{money(pay.total)}</b>
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
