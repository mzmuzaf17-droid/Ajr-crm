import Link from 'next/link';
import { Card, CardTitle, EmptyState, PageHeader, cx } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { when } from '@/lib/format';
import { TASK_LABEL, type TaskKind } from '@/lib/labels';

export const metadata = { title: 'Vazifalarim' };

type T = { id: string; kind: TaskKind; due_at: Date; note: string | null; lead_id: string; full_name: string | null; phone_masked: string; bucket: string };

export default async function TasksPage() {
  const me = await requireMe(['operator', 'manager']);
  const rows = await db(me, (tx) =>
    tx.q<T>(
      `select t.id, t.kind, t.due_at, t.note, t.lead_id, v.full_name, v.phone_masked,
              case when t.due_at < now() then 'late'
                   when (t.due_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date then 'today'
                   else 'later' end as bucket
       from public.tasks t join public.v_leads v on v.id = t.lead_id
       where t.assignee_id = auth.uid() and t.status = 'open' order by t.due_at limit 500`,
    ),
  );
  const groups = [
    { id: 'late', title: 'Kechikkan' },
    { id: 'today', title: 'Bugun' },
    { id: 'later', title: 'Keyingi' },
  ];
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Vazifalarim" subtitle="Vaqti kelgan va o‘tib ketganlari tepada" />
      {rows.length === 0 && <EmptyState title="Ochiq vazifa yo‘q">Lid kartochkasida “Vazifa” orqali qo‘shiladi.</EmptyState>}
      {groups.map((g) => {
        const items = rows.filter((r) => r.bucket === g.id);
        if (!items.length) return null;
        return (
          <Card key={g.id}>
            <CardTitle action={<span className="text-sm text-subtle">{items.length} ta</span>}>{g.title}</CardTitle>
            <ul className="divide-y divide-line">
              {items.map((t) => (
                <li key={t.id}>
                  <Link href={`/lid/${t.lead_id}`} className="flex flex-wrap items-center gap-3 px-5 py-3 hover:bg-muted">
                    <span className={cx('w-32 text-sm font-semibold', g.id === 'late' && 'text-danger')}>{when(t.due_at)}</span>
                    <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary-strong">{TASK_LABEL[t.kind]}</span>
                    <span className="flex-1 font-semibold">{t.full_name ?? 'Ismsiz'}</span>
                    <span className="text-sm text-subtle">{t.note ?? t.phone_masked}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        );
      })}
    </div>
  );
}
