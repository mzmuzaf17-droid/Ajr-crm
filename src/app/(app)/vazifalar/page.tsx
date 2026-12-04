import { PageHeader } from '@/components/ui';
import { TaskBoard, type TaskCard } from '@/features/tasks/board';
import { taskBoardPage } from '@/features/tasks/queries';
import { db, requireMe } from '@/lib/auth';
import type { Stage, TaskKind } from '@/lib/labels';

export const metadata = { title: 'Vazifalar' };

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const me = await requireMe();
  const params = await searchParams;
  const { rows, c, pages } = await db(me, (tx) => taskBoardPage(tx, params));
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
      <TaskBoard tasks={tasks} counts={c} pages={pages} />
    </>
  );
}
