import Link from 'next/link';
import { cx, SegCount, segItem, segTrack } from '@/components/ui';
import { taskBoard, type TaskFilter } from '@/features/tasks/queries';
import { TaskQueue } from '@/features/tasks/queue';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';
import { number } from '@/lib/format';

export const metadata = { title: 'Vazifalar' };

const TABS: { key: TaskFilter; label: string; href: string }[] = [
  { key: 'all', label: 'Hammasi', href: '/vazifalar' },
  { key: 'calls', label: 'Qo‘ng‘iroq', href: '/vazifalar?qongiroq=1' },
  { key: 'other', label: 'Boshqa', href: '/vazifalar?boshqa=1' },
];

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ qongiroq?: string | string[]; boshqa?: string | string[] }>;
}) {
  const p = await searchParams;
  const filter: TaskFilter = p.qongiroq === '1' ? 'calls' : p.boshqa === '1' ? 'other' : 'all';
  const me = await requireMe();
  const { rows, counts, products, dial } = await db(me, async (tx) => {
    const [board, products, [tel]] = await Promise.all([
      taskBoard(tx, filter),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ v: DialSettings | null }>(`select value as v from public.settings where key = 'telephony'`),
    ]);
    return { ...board, products, dial: tel?.v ?? DEFAULT_DIAL };
  });
  const tasks = rows.map((r) => ({
    ...r,
    due_at: new Date(r.due_at).toISOString(),
    dial: r.phone && dialHref(r.phone, dial),
  }));
  return (
    <TaskQueue
      // Another tab starts from its own first task.
      key={filter}
      tasks={tasks}
      counts={counts}
      products={products}
      tabs={
        <nav aria-label="Vazifa turi" className={cx(segTrack(true), 'shrink-0 flex-nowrap!')}>
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={t.key === filter ? 'page' : undefined}
              className={segItem(t.key === filter, 'flex-auto gap-1! px-1! text-[13px]! max-sm:text-xs!')}
            >
              {t.label} <SegCount active={t.key === filter}>{number(counts.filter[t.key])}</SegCount>
            </Link>
          ))}
        </nav>
      }
    />
  );
}
