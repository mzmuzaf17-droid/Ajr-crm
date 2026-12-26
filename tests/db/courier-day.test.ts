// B1.2 (docs/loyiha.md 17): the courier's daily list — v_courier_day.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const as = async (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);

const today = async (tx: Tx) =>
  (await tx.q<{ d: string }>(`select ((now() at time zone 'Asia/Tashkent')::date)::text as d`))[0]!.d;

interface Row {
  order_id: string;
  lead_id: string;
  courier_id: string;
  courier_name: string;
  delivery_date: string;
  delivery_state: string;
  full_name: string;
  phone: string;
  region: string | null;
  address: string | null;
  items: string;
  qty: number;
  total: string | number;
  owner_name: string | null;
}

/** Two couriers; three operator orders handed to courier A today, one of them later canceled. */
async function setup(tx: Tx) {
  await as(tx, DEMO_USERS.admin);
  const [a] = await tx.q<{ id: string }>(
    `select public.admin_save_courier('{"full_name":"Kuryer A","phone":"901112233"}') as id`,
  );
  const [b] = await tx.q<{ id: string }>(
    `select public.admin_save_courier('{"full_name":"Kuryer B","phone":"901112244"}') as id`,
  );
  await as(tx, DEMO_USERS.operator);
  const orders = await tx.q<{ order_id: string }>(
    `select order_id from public.v_leads where stage = 'confirmed' and owner_id = $1 and order_id is not null
     order by created_at limit 4`,
    [DEMO_USERS.operator],
  );
  expect(orders.length).toBe(4);
  const day = await today(tx);
  await as(tx, DEMO_USERS.admin);
  const hand = (order: string, courier: string) =>
    tx.q(`select public.set_order_delivery($1, 'with_courier', $2)`, [
      order,
      { expected_version: 0, courier_id: courier, delivery_date: day },
    ]);
  await hand(orders[0]!.order_id, a!.id);
  await hand(orders[1]!.order_id, a!.id);
  await hand(orders[2]!.order_id, a!.id);
  await hand(orders[3]!.order_id, b!.id);
  // #2 delivered, #3 returned then canceled (not on the list any more).
  await tx.q(`select public.set_order_delivery($1, 'delivered', '{"expected_version":1}')`, [orders[1]!.order_id]);
  await tx.q(`select public.set_order_delivery($1, 'returned', '{"expected_version":1,"reason":"refused"}')`, [
    orders[2]!.order_id,
  ]);
  await tx.q(`select public.set_order_delivery($1, 'canceled', '{"expected_version":2}')`, [orders[2]!.order_id]);
  await as(tx, DEMO_USERS.operator);
  return { a: a!.id, b: b!.id, day, orders: orders.map((o) => o.order_id) };
}

const list = (tx: Tx, courier: string, day: string) =>
  tx.q<Row>(`select * from public.v_courier_day where courier_id = $1 and delivery_date = $2::date order by order_id`, [
    courier,
    day,
  ]);

describe('v_courier_day (B1.2)', () => {
  it('admin sees the day list of a courier: customer, full phone, address, items, sum; canceled orders are left out', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const s = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      const rows = await list(tx, s.a, s.day);
      expect(rows.map((r) => r.order_id).sort()).toEqual([s.orders[0], s.orders[1]].sort());
      for (const r of rows) {
        expect(r.courier_name).toBe('Kuryer A');
        expect(r.phone).toMatch(/^\+998\d{9}$/);
        expect(r.full_name.length).toBeGreaterThan(0);
        expect(r.address).toBeTruthy();
        expect(r.items).toMatch(/× \d+/);
        expect(r.qty).toBeGreaterThan(0);
        expect(Number(r.total)).toBeGreaterThan(0);
        expect(r.owner_name).toBeTruthy();
      }
      expect(rows.find((r) => r.order_id === s.orders[1])!.delivery_state).toBe('delivered');
      expect(rows.find((r) => r.order_id === s.orders[0])!.delivery_state).toBe('with_courier');
      // Courier B has only its own order.
      expect((await list(tx, s.b, s.day)).map((r) => r.order_id)).toEqual([s.orders[3]]);
    });
  });

  it('totals over the whole filter come from the view (count, sum, delivered sum)', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const s = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      const [t] = await tx.q<{ n: number; total: string; delivered: string; expected: string }>(
        `select count(*)::int as n, sum(total)::text as total,
           coalesce(sum(total) filter (where delivery_state = 'delivered'), 0)::text as delivered,
           (select sum(total)::text from public.orders where id = any($3::uuid[])) as expected
         from public.v_courier_day where courier_id = $1 and delivery_date = $2::date`,
        [s.a, s.day, [s.orders[0], s.orders[1]]],
      );
      expect(t!.n).toBe(2);
      expect(t!.total).toBe(t!.expected);
      const [d] = await tx.q<{ total: string }>(`select total::text from public.orders where id = $1`, [s.orders[1]]);
      expect(t!.delivered).toBe(d!.total);
    });
  });

  it('another operator does not see these orders (RLS of the caller applies)', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const s = await setup(tx);
      await as(tx, DEMO_USERS.operator2);
      expect(await list(tx, s.a, s.day)).toEqual([]);
      await as(tx, DEMO_USERS.rop);
      expect((await list(tx, s.a, s.day)).length).toBe(2);
    });
  });

  it('anonymous callers cannot read the view', async () => {
    await expect(
      db.tx(async (tx) => {
        await tx.q('set local role anon');
        await tx.q('select * from public.v_courier_day limit 1');
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
