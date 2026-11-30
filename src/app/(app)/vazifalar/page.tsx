import Link from 'next/link';
import { Card, CardTitle, EmptyState, PageHeader, cx } from '@/components/ui';
import { TaskItem, type TaskRow } from '@/features/tasks/task-list';
import { db, requireMe } from '@/lib/auth';
import { WEEKDAYS_LONG, addDays, dmy, weekDays, weekStart } from '@/lib/calendar';
import { localDateISO, time } from '@/lib/format';
import { TASK_LABEL } from '@/lib/labels';

export const metadata = { title: 'Vazifalarim' };

type Bucket = 'late' | 'today' | 'tomorrow' | 'week' | 'later';
type Row = TaskRow & { bucket: Bucket; day: string };

const GROUPS: { id: Bucket; title: string }[] = [
  { id: 'late', title: 'Kechikkan' },
  { id: 'today', title: 'Bugun' },
  { id: 'tomorrow', title: 'Ertaga' },
  { id: 'week', title: 'Shu hafta' },
  { id: 'later', title: 'Keyinroq' },
];

/** My open tasks (S23, AC-153): groups with "Bajarildi" / "Ko‘chirish", or a week view. */
export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['operator', 'manager']);
  const sp = await searchParams;
  const view = sp.v === 'hafta' ? 'hafta' : 'royxat';
  const today = localDateISO();
  const monday = /^\d{4}-\d{2}-\d{2}$/.test(sp.hafta ?? '') ? weekStart(sp.hafta!) : weekStart(today);

  const data = await db(me, async (tx) => {
    const rows = await tx.q<Row>(
      `select t.id, t.kind, t.due_at, t.note, t.lead_id, v.full_name, v.phone_masked,
              (t.due_at at time zone 'Asia/Tashkent')::date::text as day,
              case when t.due_at < now() then 'late'
                   when (t.due_at at time zone 'Asia/Tashkent')::date = $1::date then 'today'
                   when (t.due_at at time zone 'Asia/Tashkent')::date = $1::date + 1 then 'tomorrow'
                   when (t.due_at at time zone 'Asia/Tashkent')::date < $2::date + 7 then 'week'
                   else 'later' end as bucket
       from public.tasks t join public.v_leads v on v.id = t.lead_id
       where t.assignee_id = auth.uid() and t.status = 'open' order by t.due_at limit 500`,
      [today, weekStart(today)],
    );
    const [w] = await tx.q<{ start: string | null; end: string | null }>(
      `select (select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'start' as start,
              (select value from public.app_settings where key = 'shifts') -> coalesce(p.shift::text, 'all') ->> 'end' as "end"
       from public.profiles p where p.id = auth.uid()`,
    );
    return { rows, shift: { start: w?.start?.slice(0, 5) ?? '09:00', end: w?.end?.slice(0, 5) ?? '21:00' } };
  });

  const tab = (id: string, label: string, href: string) => (
    <Link
      href={href}
      role="tab"
      aria-selected={view === id}
      className={cx(
        '-mb-px border-b-2 px-3 py-2 text-sm font-semibold',
        view === id ? 'border-primary text-fg' : 'border-transparent text-subtle hover:text-fg',
      )}
    >
      {label}
    </Link>
  );
  const late = data.rows.filter((r) => r.bucket === 'late').length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Vazifalarim"
        subtitle={late ? `${late} ta vazifa kechikkan — avval ularni bajaring` : 'Kechikkan vazifa yo‘q'}
      />
      <div className="flex gap-1 border-b border-line" role="tablist" aria-label="Ko‘rinish">
        {tab('royxat', 'Ro‘yxat', '/vazifalar')}
        {tab('hafta', 'Hafta', '/vazifalar?v=hafta')}
      </div>

      {view === 'royxat' && (
        <>
          {data.rows.length === 0 && (
            <EmptyState title="Ochiq vazifa yo‘q">
              Lid kartochkasida “Vazifa” orqali qo‘shasiz yoki etap o‘zgarganda o‘zi qo‘yiladi.
            </EmptyState>
          )}
          {GROUPS.map((g) => {
            const items = data.rows.filter((r) => r.bucket === g.id);
            if (!items.length) return null;
            return (
              <Card key={g.id} data-testid={`tasks-${g.id}`}>
                <CardTitle action={<span className="text-sm text-subtle">{items.length} ta</span>}>
                  <span className={g.id === 'late' ? 'text-danger' : undefined}>{g.title}</span>
                </CardTitle>
                <ul className="divide-y divide-line">
                  {items.map((t) => (
                    <TaskItem key={t.id} t={t} late={g.id === 'late'} shift={data.shift} />
                  ))}
                </ul>
              </Card>
            );
          })}
        </>
      )}

      {view === 'hafta' && (
        <section aria-label="Hafta" className="flex flex-col gap-3" data-testid="week">
          <div className="flex items-center gap-2">
            <Link
              href={`/vazifalar?v=hafta&hafta=${addDays(monday, -7)}`}
              className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-muted"
            >
              ‹ Oldingi hafta
            </Link>
            <Link
              href="/vazifalar?v=hafta"
              className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-muted"
            >
              Bu hafta
            </Link>
            <Link
              href={`/vazifalar?v=hafta&hafta=${addDays(monday, 7)}`}
              className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-muted"
            >
              Keyingi hafta ›
            </Link>
            <span className="ml-2 text-sm text-subtle">
              {dmy(monday)} – {dmy(addDays(monday, 6))}
            </span>
            {late > 0 && (
              <Link href="/vazifalar" className="ml-auto text-sm font-semibold text-danger hover:underline">
                {late} ta kechikkan vazifa
              </Link>
            )}
          </div>
          <div className="grid gap-2 overflow-x-auto lg:grid-cols-7">
            {weekDays(monday).map((d, i) => {
              const items = data.rows.filter((r) => r.day === d && r.bucket !== 'late');
              return (
                <div
                  key={d}
                  className={cx(
                    'flex min-h-48 flex-col gap-1.5 rounded-2xl border border-line bg-card p-2',
                    d === today && 'border-primary',
                  )}
                >
                  <p className={cx('px-1 text-xs font-semibold', d === today ? 'text-primary-strong' : 'text-subtle')}>
                    {WEEKDAYS_LONG[i]}, {Number(d.slice(8, 10))}
                  </p>
                  {items.map((t) => (
                    <Link
                      key={t.id}
                      href={`/lid/${t.lead_id}`}
                      className="rounded-xl bg-muted px-2.5 py-2 text-xs hover:ring-1 hover:ring-primary"
                    >
                      <span className="block font-semibold tabular-nums">
                        {time(t.due_at)} · {TASK_LABEL[t.kind]}
                      </span>
                      <span className="block truncate">{t.full_name ?? 'Ismsiz'}</span>
                    </Link>
                  ))}
                  {items.length === 0 && <p className="px-1 text-xs text-subtle/70">Vazifa yo‘q</p>}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
