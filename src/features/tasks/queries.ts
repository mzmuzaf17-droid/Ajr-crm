import 'server-only';
import type { Tx } from '@/lib/db/driver';
import type { TaskCard } from './board';
import { TASK_PAGE_SIZE, taskPage, type Bucket } from './schedule';

export async function taskBoardPage(tx: Tx, params: Record<string, unknown>) {
  const counts = await tx.q<{ bucket: Bucket; n: number }>(
    'select bucket, count(*)::int as n from public.v_tasks group by bucket',
  );
  const c: Record<Bucket, number> = { overdue: 0, today: 0, later: 0 };
  for (const r of counts) c[r.bucket] = r.n;
  const pages = {
    overdue: taskPage(params.overdue, c.overdue),
    today: taskPage(params.today, c.today),
    later: taskPage(params.later, c.later),
  };
  const rows = await tx.q<Omit<TaskCard, 'due_at'> & { due_at: Date }>(
    `select id, lead_id, kind, title, due_at, bucket, stage, attempts, full_name, product_name from (
         select id, lead_id, kind, title, due_at, bucket, stage, attempts, full_name, product_name,
           row_number() over (partition by bucket order by due_at, id) -
           case bucket when 'overdue' then $1::bigint when 'today' then $2::bigint else $3::bigint end as slot
         from public.v_tasks
       ) x where slot between 1 and $4::bigint order by due_at, id`,
    [
      (pages.overdue - 1) * TASK_PAGE_SIZE,
      (pages.today - 1) * TASK_PAGE_SIZE,
      (pages.later - 1) * TASK_PAGE_SIZE,
      TASK_PAGE_SIZE,
    ],
  );
  return { rows, c, pages };
}
