import Link from 'next/link';
import { PageHeader } from '@/components/ui';
import { TaskBoard } from '@/features/tasks/board';
import { taskBoard } from '@/features/tasks/queries';
import { DEFAULT_DIAL, dialHref, type DialSettings } from '@/features/telephony/parse';
import { db, requireMe } from '@/lib/auth';

export const metadata = { title: 'Vazifalar' };

export default async function TasksPage({ searchParams }: { searchParams: Promise<{ qongiroq?: string | string[] }> }) {
  const callsOnly = (await searchParams).qongiroq === '1';
  const me = await requireMe();
  const { rows, counts, products, dial } = await db(me, async (tx) => {
    const [board, products, [tel]] = await Promise.all([
      taskBoard(tx, callsOnly),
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
    <>
      <PageHeader
        title="Vazifalar"
        actions={
          <nav
            aria-label="Vazifa turi"
            className="flex flex-wrap gap-1 rounded-lg border border-line bg-card p-1 text-xs font-semibold"
          >
            <Link
              href="/vazifalar"
              aria-current={!callsOnly ? 'page' : undefined}
              className={`rounded-md px-3 py-2 ${!callsOnly ? 'bg-primary text-primary-fg' : 'hover:bg-muted'}`}
            >
              Hammasi
            </Link>
            <Link
              href="/vazifalar?qongiroq=1"
              aria-current={callsOnly ? 'page' : undefined}
              className={`rounded-md px-3 py-2 ${callsOnly ? 'bg-primary text-primary-fg' : 'hover:bg-muted'}`}
            >
              Qo‘ng‘iroqlar
            </Link>
          </nav>
        }
        subtitle={
          <>
            Muddati o‘tgan: <b className={counts.overdue ? 'text-danger' : ''}>{counts.overdue}</b> · Bugun:{' '}
            <b>{counts.today}</b> · Keyingi: <b>{counts.later}</b>
          </>
        }
      />
      <TaskBoard tasks={tasks} counts={counts} products={products} />
    </>
  );
}
