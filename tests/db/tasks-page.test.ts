import { beforeAll, expect, it } from 'vitest';
import { taskBoardPage } from '@/features/tasks/queries';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import type { Driver } from '@/lib/db/driver';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

it('exposes cards beyond 150 by bucket without mixing in another operator’s tasks', async () => {
  await asOwner(db, async (tx) => {
    await tx.q(
      `insert into public.tasks (kind, title, due_at, assignee_id, created_by)
      select 'other', 'Page sample ' || n, now() + interval '40 days', $1, $1 from generate_series(1, 151) n`,
      [U.operator],
    );
    await tx.q(
      `insert into public.tasks (kind, title, due_at, assignee_id, created_by)
      values ('other', 'Another operator', now() + interval '40 days', $1, $1)`,
      [U.operator2],
    );
    await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.operator })]);
    await tx.q('set local role authenticated');
    const first = await taskBoardPage(tx, {});
    const second = await taskBoardPage(tx, { later: '2' });
    const sample = [...first.rows, ...second.rows].filter((r) => r.title?.startsWith('Page sample'));
    expect(first.rows.filter((r) => r.bucket === 'later')).toHaveLength(150);
    expect(second.pages.later).toBe(2);
    expect(new Set(sample.map((r) => r.id)).size).toBe(151);
    expect(sample).toHaveLength(151);
    expect(second.rows.some((r) => r.title === 'Another operator')).toBe(false);
    expect(second.rows.filter((r) => r.bucket === 'today')).toEqual(first.rows.filter((r) => r.bucket === 'today'));
  });
});
