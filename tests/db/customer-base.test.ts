import { afterAll, beforeAll, expect, it } from 'vitest';
import { baseFilter, customerHistory, listCustomers } from '@/features/customers/queries';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let database: Driver;
beforeAll(async () => {
  database = await freshDb();
});
afterAll(async () => {
  await database?.close();
});

it('groups repeat leads into one customer and hides numbers and data outside the operator role', async () => {
  await asUser(database, users.operator, async (tx) => {
    const create = async () =>
      (
        await tx.q<{ result: { id: string } }>('select public.create_lead($1) result', [
          { full_name: 'Mijoz Baza Sinov', phone: '97 000 44 31' },
        ])
      )[0]!.result.id;
    const old = await create();
    await tx.q('select public.change_stage($1,$2,$3)', [old, 'refused', { reason: 'not_needed' }]);
    const latest = await create();
    const filter = baseFilter({ q: '97 000 44 31' });
    const x = await listCustomers(tx, filter);
    expect(x.total).toBe(1);
    expect(x.rows[0]).toMatchObject({ lead_id: [old, latest].sort().at(-1), leads: 2, orders: 0 });
    expect(x.rows[0]!.phone_masked).toContain('***');
    const history = await customerHistory(tx, x.rows[0]!.customer_id);
    expect(history.map((l) => l.id).sort()).toEqual([old, latest].sort());
    expect((await listCustomers(tx, { ...filter, onlyBuyers: true })).total).toBe(0);
  });

  const other = await asUser(
    database,
    users.operator2,
    async (tx) => (await listCustomers(tx, baseFilter({}))).rows[0],
  );
  expect(other).toBeDefined();
  await asUser(database, users.operator, async (tx) => {
    expect(await customerHistory(tx, other!.customer_id)).toEqual([]);
  });
});
