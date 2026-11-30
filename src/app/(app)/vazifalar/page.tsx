import { PageHeader } from '@/components/ui';
import { LeadPanel } from '@/features/leads/lead-panel';
import { TaskBoard, type Bucket, type TaskCard } from '@/features/tasks/board';
import { db, requireMe } from '@/lib/auth';
import type { Stage, TaskKind } from '@/lib/labels';

export const metadata = { title: 'Vazifalar' };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const { rows, counts, products } = await db(me, async (tx) => {
    const rows = await tx.q<Omit<TaskCard, 'due_at'> & { due_at: Date }>(
      `select * from (
         select id, lead_id, kind, title, due_at, bucket, stage, attempts, full_name, product_name,
           row_number() over (partition by bucket order by due_at) as rn
         from public.v_tasks
       ) x where rn <= 150 order by due_at`,
    );
    const counts = await tx.q<{ bucket: Bucket; n: number }>(
      'select bucket, count(*)::int as n from public.v_tasks group by bucket',
    );
    const products = await tx.q<{ id: string; name: string; price: number }>(
      'select id, name, price from public.products where is_active order by sort, name',
    );
    return { rows, counts, products };
  });
  const c = { overdue: 0, today: 0, later: 0 } as Record<Bucket, number>;
  for (const r of counts) c[r.bucket] = r.n;
  const tasks: TaskCard[] = rows.map((r) => ({
    id: r.id,
    lead_id: r.lead_id,
    kind: r.kind as TaskKind,
    title: r.title,
    due_at: new Date(r.due_at).toISOString(),
    bucket: r.bucket,
    stage: r.stage as Stage | null,
    attempts: r.attempts,
    full_name: r.full_name,
    product_name: r.product_name,
  }));
  const lid = typeof sp.lid === 'string' ? sp.lid : null;
  return (
    <>
      <PageHeader
        title="Vazifalar"
        subtitle={
          <>
            Muddati o‘tgan: <b className={c.overdue ? 'text-danger' : ''}>{c.overdue}</b> · Bugun: <b>{c.today}</b> ·
            Keyingi: <b>{c.later}</b>
          </>
        }
      />
      <TaskBoard tasks={tasks} counts={c} />
      {lid && <LeadPanel key={lid} me={me} id={lid} products={products} />}
    </>
  );
}
