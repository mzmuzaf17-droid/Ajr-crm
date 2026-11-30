import { redirect } from 'next/navigation';
import { Card, CardTitle, EmptyState, cx } from '@/components/ui';
import { NextLeadHero, type NextLead } from '@/features/home/next-lead-hero';
import { queueReason } from '@/features/leads/queue-reason';
import type { LeadRow } from '@/features/leads/types';
import { ArriveBanner } from '@/features/plan/arrive-banner';
import { PlanCard, RatingCard, type PlanProgress, type RatingRow } from '@/features/plan/plan-card';
import { TaskItem, type TaskRow } from '@/features/tasks/task-list';
import { db, homeFor, requireMe } from '@/lib/auth';
import { money } from '@/lib/format';

export const metadata = { title: 'Bosh sahifa' };

type Stats = { attempts_today: number; orders_today: number; sum_today: number; pending_orders: number; active_leads: number };

/** Operator home (S23, AC-150, ui.md 6.1a). Other roles go to their own start page. */
export default async function Home() {
  const me = await requireMe();
  if (me.role !== 'operator') redirect(homeFor(me.role));

  const data = await db(me, async (tx) => {
    const [stats] = await tx.q<Stats>('select * from public.v_operator_stats where operator_id = auth.uid()');
    const queue = await tx.q<LeadRow>('select * from public.v_queue where assigned_to = auth.uid() order by queue_group, queue_sort limit 50');
    const next = queue[0] ?? null;
    const [phone] = next ? await tx.q<{ p: string | null }>('select public.get_full_phone($1) as p', [next.id]) : [];
    const [plan] = await tx.q<PlanProgress>('select * from public.v_plan_progress where operator_id = auth.uid()');
    const rating = await tx.q<RatingRow>('select * from public.room_rating(null)');
    const [me2] = await tx.q<{ arrived_at: Date | null; start: string | null; end: string | null }>(
      `select (select arrived_at from public.v_attendance a where a.profile_id = auth.uid() and a.day = (now() at time zone 'Asia/Tashkent')::date) as arrived_at,
              (select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'start' as start,
              (select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'end' as "end"
       from public.profiles p where p.id = auth.uid()`,
    );
    const tasks = await tx.q<TaskRow & { late: boolean }>(
      `select t.id, t.kind, t.due_at, t.note, t.lead_id, v.full_name, v.phone_masked, t.due_at < now() as late
       from public.tasks t join public.v_leads v on v.id = t.lead_id
       where t.assignee_id = auth.uid() and t.status = 'open'
         and (t.due_at at time zone 'Asia/Tashkent')::date <= (now() at time zone 'Asia/Tashkent')::date
       order by t.due_at limit 50`,
    );
    return { stats, queue, next, phone: phone?.p ?? null, plan: plan ?? null, rating, att: me2!, tasks };
  });

  const s = data.stats;
  const n = data.next;
  const next: NextLead | null = n
    ? {
        id: n.id,
        full_name: n.full_name,
        phone_masked: n.phone_masked,
        product: n.items_label || n.product_interest,
        stage: n.stage,
        reason: queueReason(n),
        urgent: !!n.next_task_at && new Date(n.next_task_at) <= new Date(),
        is_returning: n.is_returning,
      }
    : null;
  const shift = { start: data.att.start?.slice(0, 5) ?? '09:00', end: data.att.end?.slice(0, 5) ?? '21:00' };
  const late = data.tasks.filter((t) => t.late);

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Bosh sahifa</h1>
      {!data.att.arrived_at && <ArriveBanner shiftStart={data.att.start} />}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <NextLeadHero lead={next} fullPhone={data.phone} waiting={Math.max(0, data.queue.length - 1)} />
        <div className="flex flex-col gap-4">
          <PlanCard p={data.plan} />
        </div>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Card>
          <CardTitle action={<span className="text-sm text-subtle">{late.length ? `${late.length} ta kechikkan` : `${data.tasks.length} ta`}</span>}>
            Bugungi vazifalar
          </CardTitle>
          {data.tasks.length === 0 ? (
            <div className="px-5 pb-5">
              <EmptyState title="Bugunga vazifa yo‘q">Lid kartochkasida “Vazifa” orqali qo‘shasiz yoki etap o‘zgarganda o‘zi qo‘yiladi.</EmptyState>
            </div>
          ) : (
            <ul className="divide-y divide-line" data-testid="today-tasks">
              {data.tasks.map((t) => (
                <TaskItem key={t.id} t={t} late={t.late} shift={shift} />
              ))}
            </ul>
          )}
        </Card>
        <RatingCard rows={data.rating} />
      </div>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-[18px] border border-line bg-line lg:grid-cols-4" data-testid="today-kpis">
        {[
          { k: 'Bugungi qo‘ng‘iroq urinishlari', v: String(s?.attempts_today ?? 0) },
          { k: 'Faol lidlar', v: String(s?.active_leads ?? 0) },
          { k: 'Tasdiq kutayotgan buyurtma', v: String(s?.pending_orders ?? 0) },
          { k: `Bugun tasdiqlangan · ${s?.orders_today ?? 0} ta`, v: money(s?.sum_today ?? 0), money: true },
        ].map((x) => (
          <div key={x.k} className="bg-card px-5 py-4">
            <dt className="text-xs text-subtle">{x.k}</dt>
            <dd className={cx('mt-1 text-2xl font-bold tabular-nums', x.money && 'text-money')}>{x.v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
