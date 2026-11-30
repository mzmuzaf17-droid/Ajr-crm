import { AlertTriangle, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { Card, CardTitle, cx, EmptyState, Kpi, PageHeader } from '@/components/ui';
import { LeadPanel } from '@/features/leads/lead-panel';
import { db, requireMe } from '@/lib/auth';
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

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const { d, tasks, products } = await db(me, async (tx) => {
    const [r] = await tx.q<{ d: Dash }>('select public.dashboard() as d');
    const tasks = await tx.q<{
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
    );
    const products = await tx.q<{ id: string; name: string; price: number }>(
      'select id, name, price from public.products where is_active order by sort, name',
    );
    return { d: r!.d, tasks, products };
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
  const lid = typeof sp.lid === 'string' ? sp.lid : null;

  return (
    <>
      <PageHeader
        title={`Salom, ${me.full_name.split(' ')[0]}!`}
        subtitle={`${monthName} oyi natijalari va bugungi ishlar`}
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Tasdiqlangan buyurtmalar" value={number(d.confirmed_count)} hint={money(d.confirmed_sum)} />
        <Kpi
          label="Jarayonda (ochiq lidlar)"
          value={number(d.open_leads)}
          hint="Yangi, Ko‘tarmadi, Gaplashdik, O‘ylab ko‘radi"
        />
        <Kpi
          label="Bugungi vazifalar"
          value={number(d.tasks_today + d.tasks_overdue)}
          hint={
            d.tasks_overdue ? (
              <span className="font-semibold text-danger">{d.tasks_overdue} tasi kechikkan</span>
            ) : (
              'Kechikkan yo‘q'
            )
          }
          tone={d.tasks_overdue ? 'danger' : undefined}
        />
        <Kpi
          label="Konversiya (oy)"
          value={pct(d.confirmed_of_month_leads, d.leads_month)}
          hint={`${d.leads_month} lid → ${d.confirmed_of_month_leads} buyurtma`}
        />
        <div className="col-span-2 rounded-2xl border border-sidebar bg-sidebar px-4 py-3 text-white lg:col-span-1">
          <div className="text-xs text-sidebar-fg">
            {me.role === 'admin' ? 'Operator oyligi (jami sotuvdan)' : 'Mening oyligim'}
          </div>
          <div className="text-2xl font-bold">{money(d.pay.total)}</div>
          <div className="text-xs text-sidebar-fg">
            {d.pay.percent}%: {money(d.pay.commission)} · bonus: {money(d.pay.bonus)}
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/15" aria-hidden>
            <div
              className="h-full rounded-full bg-[#4ade80]"
              style={{ width: `${Math.round(bonusProgress * 100)}%` }}
            />
          </div>
          <div className="mt-1 text-xs text-sidebar-fg">
            Keyingi {money(d.pay.bonus_amount)} bonusgacha: {money(d.pay.to_next_bonus)}
          </div>
        </div>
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
            Bugun qilinadigan ishlar
          </CardTitle>
          <div className="px-3 pb-3">
            {tasks.length === 0 ? (
              <EmptyState title="Bugunga vazifa qolmadi">Yangi lidlar kelsa, shu yerda ko‘rinadi.</EmptyState>
            ) : (
              <ul className="flex flex-col">
                {tasks.map((t) => (
                  <li key={t.id}>
                    <Link
                      href={t.lead_id ? `/?lid=${t.lead_id}` : '/vazifalar'}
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

      {lid && <LeadPanel key={lid} me={me} id={lid} products={products} />}
    </>
  );
}
