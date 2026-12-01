import { AlertTriangle, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Card, CardTitle, cx, EmptyState, Kpi, PageHeader } from '@/components/ui';
import { loadRating, type RatingPeriod } from '@/features/rating/queries';
import { RatingTable } from '@/features/rating/rating-table';
import { db, requireMe, type Me } from '@/lib/auth';
import { date, duration, minutesSince, money, number, pct, when } from '@/lib/format';
import { TASK_LABEL, type TaskKind } from '@/lib/labels';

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

interface Dash {
  month_start: string;
  confirmed_count: number;
  confirmed_sum: number;
  open_leads: number;
  tasks_overdue: number;
  tasks_today: number;
  leads_month: number;
  confirmed_of_month_leads: number;
  new_uncalled: number;
  oldest_new_at: string | null;
  pay: {
    sales: number;
    commission: number;
    bonus: number;
    total: number;
    to_next_bonus: number;
    bonus_step: number;
    bonus_amount: number;
    percent: number;
  };
  daily: { day: string; count: number; sum: number }[];
}

interface Plan {
  plan: number;
  sold: number;
  sold_today: number;
  today_needed: number;
  days_left: number;
  days_total: number;
  orders: number;
}

interface Counts {
  customers: number;
  leads: number;
  new_leads: number;
  new_today: number;
}

const firstName = (me: Me) => me.full_name.split(' ')[0];

function Tabs({ active }: { active: 'umumiy' | 'reyting' }) {
  const tab = (key: 'umumiy' | 'reyting', label: string, href: string) => (
    <Link
      href={href}
      aria-current={active === key ? 'page' : undefined}
      className={cx(
        'flex min-h-9 items-center rounded-lg px-4 text-sm font-semibold',
        active === key ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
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

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const me = await requireMe();
  const sp = await searchParams;
  if (sp.tab === 'reyting') return <RatingView me={me} period={sp.davr === 'oy' ? 'month' : 'day'} />;
  const { d, tasks, plan, counts } = await db(me, async (tx) => {
    const [[r], tasks, [p], [c]] = await Promise.all([
      tx.q<{ d: Dash }>('select public.dashboard() as d'),
      tx.q<{
        id: string;
        lead_id: string | null;
        kind: TaskKind;
        title: string | null;
        due_at: Date;
        bucket: string;
        full_name: string | null;
        product_name: string | null;
      }>(
        `select id, lead_id, kind, title, due_at, bucket, full_name, product_name from public.v_tasks where bucket in ('overdue', 'today') order by due_at limit 12`,
      ),
      // Operator: own plan. ROP / admin: the plans of the operators they see (their room / everyone).
      tx.q<Plan>(
        `with ps as (
           select public.plan_status(u.id) as s, u.room_id from public.users u
           where u.role = 'operator' and u.is_active and (public.current_app_role() <> 'operator' or u.id = auth.uid())
         )
         select coalesce(sum((s->>'plan')::bigint), 0)::bigint as plan, coalesce(sum((s->>'sold')::bigint), 0)::bigint as sold,
           coalesce(sum((s->>'sold_today')::bigint), 0)::bigint as sold_today, coalesce(sum((s->>'today_needed')::bigint), 0)::bigint as today_needed,
           coalesce(sum((s->>'orders')::int), 0)::int as orders, coalesce(max((s->>'days_left')::int), 0) as days_left,
           coalesce(max(public.workdays_left(room_id, date_trunc('month', now() at time zone 'Asia/Tashkent')::date)), 0) as days_total
         from ps`,
      ),
      tx.q<Counts>(
        `select count(distinct customer_id)::int as customers, count(*)::int as leads,
           count(*) filter (where stage = 'new')::int as new_leads,
           count(*) filter (where created_at >= (date_trunc('day', now() at time zone 'Asia/Tashkent') at time zone 'Asia/Tashkent'))::int as new_today
         from public.v_leads`,
      ),
    ]);
    return { d: r!.d, tasks, plan: p!, counts: c! };
  });
  const now = new Date();
  const monthStart = new Date(d.month_start);
  const monthName = MONTHS[new Date(monthStart.getTime() + 5 * 3600_000).getUTCMonth()];
  const max = Math.max(1, ...d.daily.map((x) => x.count));
  const daysInMonth = new Date(
    Date.UTC(monthStart.getUTCFullYear(), new Date(monthStart.getTime() + 5 * 3600_000).getUTCMonth() + 1, 0),
  ).getUTCDate();
  const firstDay = new Date(monthStart.getTime() + 5 * 3600_000).toISOString().slice(0, 8);
  const byDay = new Map(d.daily.map((x) => [x.day, x]));
  const bonusProgress = 1 - d.pay.to_next_bonus / d.pay.bonus_step;
  const isOperator = me.role === 'operator';
  const progress = plan.plan > 0 ? Math.min(100, Math.round((100 * plan.sold) / plan.plan)) : 0;
  // Pace: the share of working days already behind us vs. the share of the plan sold.
  const passed = Math.max(0, plan.days_total - plan.days_left);
  const expected = plan.days_total > 0 ? (plan.plan * passed) / plan.days_total : 0;
  const slow = plan.plan > 0 && passed > 0 && plan.sold < expected * 0.9;
  const lastDay = `${daysInMonth}.${String(new Date(monthStart.getTime() + 5 * 3600_000).getUTCMonth() + 1).padStart(2, '0')}`;

  return (
    <>
      <PageHeader
        title={`Salom, ${firstName(me)}!`}
        subtitle={`${monthName} oyi natijalari va bugungi ishlar`}
        actions={<Tabs active="umumiy" />}
      />

      <section className="rounded-2xl border border-line bg-card p-5" aria-labelledby="plan-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="plan-title" className="text-[15px] font-bold">
            {isOperator ? 'Mening rejam' : me.role === 'rop' ? `Xona rejasi${me.room_name ? ` · ${me.room_name}` : ''}` : 'Barcha xonalar rejasi'}
          </h2>
          <span className="flex items-center gap-3 text-xs text-subtle">
            01.{lastDay.split('.')[1]} — {lastDay}
            {!isOperator && (
              <Link href="/xona" className="font-semibold text-primary hover:underline">
                Rejalarni boshqarish →
              </Link>
            )}
          </span>
        </div>
        {plan.plan === 0 ? (
          <p className="mt-3 text-sm text-subtle">
            {isOperator ? 'Shu oy uchun reja hali qo‘yilmagan. ROP “Xona” sahifasida qo‘yadi.' : 'Operatorlarga reja qo‘yilmagan — “Xona” sahifasida qo‘ying.'}
          </p>
        ) : (
          <>
            <div className="mt-3 text-sm font-semibold text-subtle">Bugun</div>
            <div className="flex flex-wrap items-baseline gap-x-3">
              <span className="text-4xl font-bold tracking-tight">{money(plan.today_needed)}</span>
              <span className="text-base font-semibold text-subtle">sotish kerak</span>
              {plan.sold_today >= plan.today_needed && plan.today_needed > 0 ? (
                <span className="text-sm font-semibold text-success">✓ Bajarildi: {money(plan.sold_today)}</span>
              ) : (
                <span className="text-sm text-subtle">(bugun sotildi: {money(plan.sold_today)})</span>
              )}
            </div>
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-subtle">Bu oy sotuv</span>
              <b>
                {money(plan.sold)} / {money(plan.plan)} · {progress}%
              </b>
            </div>
            <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className={cx('h-full rounded-full', slow ? 'bg-warning' : 'bg-success')} style={{ width: `${progress}%` }} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
              <Stat label="Qolgan summa" value={money(Math.max(plan.plan - plan.sold, 0))} />
              <Stat label="Qolgan ish kuni" value={`${plan.days_left} kun`} />
              <Stat label="Zakazlar (oy)" value={`${plan.orders} ta`} />
              <Stat label="Konversiya (oy)" value={pct(d.confirmed_of_month_leads, d.leads_month)} />
            </div>
            {slow && <p className="mt-3 text-sm font-semibold text-warning">Sur’at past — kunlik rejaga yetish kerak.</p>}
          </>
        )}
        {isOperator && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line pt-3 text-sm">
            <span className="text-subtle">Mening oyligim:</span>
            <b className="text-lg">{money(d.pay.total)}</b>
            <span className="text-xs text-subtle">
              {d.pay.percent}%: {money(d.pay.commission)} · bonus: {money(d.pay.bonus)} · keyingi {money(d.pay.bonus_amount)} gacha {money(d.pay.to_next_bonus)}
            </span>
            <span className="h-1.5 w-28 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span className="block h-full rounded-full bg-success" style={{ width: `${Math.round(bonusProgress * 100)}%` }} />
            </span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Mijozlar" value={number(counts.customers)} hint="Jami mijozlar" />
        <Kpi label="Lidlar" value={number(counts.leads)} hint={`Bu oy: +${number(d.leads_month)}`} />
        <Kpi label="Yangi lidlar" value={number(counts.new_leads)} hint={`Bugun: +${number(counts.new_today)}`} />
        <Kpi
          label="Bugungi eslatmalar"
          value={number(d.tasks_today + d.tasks_overdue)}
          hint={d.tasks_overdue ? <span className="font-semibold text-danger">{d.tasks_overdue} tasi kechikkan</span> : 'Kechikkan yo‘q'}
          tone={d.tasks_overdue ? 'danger' : undefined}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardTitle
            action={
              <Link
                href="/vazifalar"
                className="flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
              >
                Hammasi <ArrowRight className="size-4" aria-hidden />
              </Link>
            }
          >
            Bugungi eslatmalar
          </CardTitle>
          <div className="px-3 pb-3">
            {tasks.length === 0 ? (
              <EmptyState title="Bugunga vazifa qolmadi">Yangi lidlar kelsa, shu yerda ko‘rinadi.</EmptyState>
            ) : (
              <ul className="flex flex-col">
                {tasks.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={t.lead_id ? `/lid/${t.lead_id}` : '/vazifalar'}
                      scroll={false}
                      className={cx(
                        'flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-muted',
                        t.bucket === 'overdue' && 'text-danger',
                      )}
                    >
                      <span
                        aria-hidden
                        className={cx('size-2 shrink-0 rounded-full', t.bucket === 'overdue' ? 'bg-danger' : 'bg-line')}
                      />
                      <span className="w-24 shrink-0 text-sm font-semibold">{when(t.due_at, now)}</span>
                      <span className="min-w-0 flex-1 truncate text-sm">
                        <span className="font-semibold">
                          {t.kind === 'other' ? (t.title ?? TASK_LABEL.other) : TASK_LABEL[t.kind]}
                        </span>
                        {t.full_name && (
                          <span className={t.bucket === 'overdue' ? '' : 'text-subtle'}> · {t.full_name}</span>
                        )}
                        {t.product_name && <span className="text-subtle"> · {t.product_name}</span>}
                      </span>
                      {t.bucket === 'overdue' && <AlertTriangle className="size-4 shrink-0" aria-label="Kechikkan" />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Card>

        <Card>
          <CardTitle>Yangi lidlar</CardTitle>
          <div className="flex flex-col gap-3 px-5 pb-5">
            <div className="text-sm text-subtle">Hali qo‘ng‘iroq qilinmagan</div>
            <div className={cx('text-4xl font-bold', d.new_uncalled > 0 && 'text-primary')}>
              {number(d.new_uncalled)} ta
            </div>
            {d.oldest_new_at && (
              <div
                className={cx(
                  'text-sm',
                  minutesSince(d.oldest_new_at, now) > 15 ? 'font-semibold text-danger' : 'text-subtle',
                )}
              >
                Eng eskisi {duration(minutesSince(d.oldest_new_at, now))} kutyapti
              </div>
            )}
            <Link
              href="/lidlar?view=list&etap=new"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[12px] bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-hover"
            >
              Qo‘ng‘iroqni boshlash <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </Card>
      </div>

      <Card>
        <CardTitle>{monthName}: kunlik tasdiqlangan buyurtmalar</CardTitle>
        <div className="px-5 pb-5">
          <div className="flex h-40 items-end gap-1" role="img" aria-label="Kunlik tasdiqlangan buyurtmalar grafigi">
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = `${firstDay}${String(i + 1).padStart(2, '0')}`;
              const x = byDay.get(day);
              const h = x ? Math.max(6, (x.count / max) * 100) : 0;
              return (
                <div
                  key={day}
                  className="group relative flex h-full flex-1 flex-col justify-end"
                  title={x ? `${date(day)}: ${x.count} ta, ${money(x.sum)}` : date(day)}
                >
                  <div
                    className={cx('rounded-t-sm', x ? 'bg-primary' : 'bg-line')}
                    style={{ height: x ? `${h}%` : '2px' }}
                  />
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-xs text-subtle">
            <span>1</span>
            <span>{Math.ceil(daysInMonth / 2)}</span>
            <span>{daysInMonth}</span>
          </div>
        </div>
      </Card>

    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-line bg-muted px-3 py-2.5">
      <div className="text-xs text-subtle">{label}</div>
      <div className="text-lg font-bold">{value}</div>
    </div>
  );
}
