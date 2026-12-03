import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS as u } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => { db = await freshDb(); });
afterAll(async () => { await db?.close(); });

const update = 'select public.record_order_delivery($1,$2,$3,$4,$5)';
const find = `select id, order_id, order_total, stage from public.v_leads
  where order_id is not null and owner_id = $1 order by id limit 1`;
type Order = { id: string; order_id: string; order_total: number; stage: string };

describe('separate fulfillment lifecycle', () => {
  it('preserves the sale and order amount; records the actor and reason for a return', async () => {
    await asUser(db, u.operator, async (tx) => {
      const [order] = await tx.q<Order>(find, [u.operator]);
      const id = order!.id;
      const oid = order!.order_id;
      expect((await tx.q('select delivery_state, delivery_version from public.orders where id=$1', [oid]))[0])
        .toMatchObject({ delivery_state: null, delivery_version: 0 });
      await tx.q(update, [id, oid, 0, 'shipped', null]);
      await tx.q(update, [id, oid, 1, 'delivered', null]);
      await tx.q(update, [id, oid, 2, 'returned', 'Test qaytimi']);
      expect((await tx.q('select delivery_state, delivery_version, status, total from public.orders where id=$1', [oid]))[0])
        .toMatchObject({ delivery_state: 'returned', delivery_version: 3, status: 'confirmed', total: order!.order_total });
      expect((await tx.q('select stage from public.v_leads where id=$1', [id]))[0]).toMatchObject({ stage: order!.stage });
      expect(await tx.q(`select actor_id, note, data->>'order_delivery' as outcome
        from public.v_lead_events where lead_id=$1 and data ? 'order_delivery' order by id`, [id]))
        .toEqual([
          { actor_id: u.operator, note: null, outcome: 'shipped' },
          { actor_id: u.operator, note: null, outcome: 'delivered' },
          { actor_id: u.operator, note: 'Test qaytimi', outcome: 'returned' },
        ]);
    });
  });

  it('rejects an unauthorized update to a different operator’s order', async () => {
    const order = await asUser(db, u.operator2, async (tx) => (await tx.q<Order>(find, [u.operator2]))[0]!);
    await asUser(db, u.operator, async (tx) => {
      await expect(tx.q(update, [order.id, order.order_id, 0, 'shipped', null])).rejects.toThrow(/NOT_FOUND/);
    });
  });

  it.each([
    ['delivered', 0, false, 'DELIVERY_TRANSITION'],
    ['delivered', 0, true, 'STALE_DELIVERY'],
    ['refused', 1, true, 'DELIVERY_REASON'],
  ] as const)('rejects %s with incorrect state, version, or missing reason', async (state, version, shipped, code) => {
    await asUser(db, u.operator, async (tx) => {
      const [order] = await tx.q<Order>(find, [u.operator]);
      if (shipped) await tx.q(update, [order!.id, order!.order_id, 0, 'shipped', null]);
      await expect(tx.q(update, [order!.id, order!.order_id, version, state, null])).rejects.toThrow(code);
    });
  });
});
