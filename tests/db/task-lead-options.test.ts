import { beforeAll, expect, it } from 'vitest';
import { findTaskLeads } from '@/features/tasks/lead-options';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

it('finds both visible pipelines while excluding other operators and contact details', async () => {
  await asOwner(db, async (tx) => {
    const [own, hidden] = await Promise.all([
      tx.q<{ id: string; customer_id: string }>(
        'select id, customer_id from public.leads where owner_id=$1 order by id limit 2',
        [DEMO_USERS.operator],
      ),
      tx.q<{ id: string; customer_id: string }>(
        'select id, customer_id from public.leads where owner_id=$1 order by id limit 1',
        [DEMO_USERS.operator2],
      ),
    ]);
    expect(own).toHaveLength(2);
    expect(hidden).toHaveLength(1);
    await tx.q("update public.customers set full_name='Task Picker Private Test' where id in ($1,$2,$3)", [
      own[0]!.customer_id,
      own[1]!.customer_id,
      hidden[0]!.customer_id,
    ]);
    await tx.q("update public.leads set pipeline='baza' where id=$1", [own[1]!.id]);
    await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: DEMO_USERS.operator })]);
    await tx.q('set local role authenticated');
    const hits = await findTaskLeads(tx, 'picker private');
    expect(hits.map(({ id, pipeline }) => [id, pipeline])).toEqual(
      expect.arrayContaining([
        [own[0]!.id, 'lidlar'],
        [own[1]!.id, 'baza'],
      ]),
    );
    expect(hits).toHaveLength(2);
    expect(Object.keys(hits[0]!).sort()).toEqual(['full_name', 'id', 'pipeline', 'product_name']);
  });
});
