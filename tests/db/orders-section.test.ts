// B1.5 "Buyurtmalar" (docs/loyiha.md 17): the orders page, the one-day wait in "Zakaz", the Atkaz notice.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadNews } from '@/features/notifications/queries';
import { ORDER_PARTS } from '@/features/orders/parts';
import { listOrders, orderSummary } from '@/features/orders/queries';
import { kanbanLeads, listLeads } from '@/features/leads/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
let product = '';
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    product = (await tx.q<{ id: string }>('select id from public.products order by sort limit 1'))[0]!.id;
  });
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
/** Writes past the row rules, as the owner of the database. */
async function raw(tx: Tx, sql: string, params: unknown[] = []) {
  await tx.exec('reset role');
  await tx.q(sql, params);
  await tx.exec('set local role authenticated');
}
const tomorrow = () => new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10);
const today = () => new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 10);
const month = () => ({ from: `${today().slice(0, 8)}01`, to: today() });

/** An open lead of the demo operator → order → ROP yes → courier: the order is with the courier. */
async function onTheWay(tx: Tx) {
  await as(tx, U.operator);
  const [l] = await tx.q<{ id: string }>(
    `select id from public.v_leads where stage = 'almost' and owner_id = $1 order by created_at limit 1`,
    [U.operator],
  );
  await tx.q(`select public.change_stage($1, 'confirmed', $2)`, [
    l!.id,
    {
      order: {
        items: [{ product_id: product, qty: 2, price: 450_000 }],
        address: 'Toshkent, Chilonzor 5',
        delivery_date: tomorrow(),
      },
    },
  ]);
  const [o] = await tx.q<{ order_id: string }>('select order_id from public.v_leads where id = $1', [l!.id]);
  await as(tx, U.rop);
  await tx.q('select public.review_order($1, true, $2)', [o!.order_id, { expected_version: 0 }]);
  await as(tx, U.logistics);
  const [k] = await tx.q<{ id: string }>('select id from public.couriers where is_active order by full_name limit 1');
  await tx.q(`select public.set_order_delivery($1, 'with_courier', $2)`, [
    o!.order_id,
    { expected_version: 1, courier_id: k!.id, delivery_date: tomorrow() },
  ]);
  return { lead: l!.id, order: o!.order_id };
}
const mark = (tx: Tx, order: string, state: 'delivered' | 'returned') =>
  tx.q(`select public.set_order_delivery($1, $2, $3)`, [
    order,
    state,
    state === 'returned' ? { expected_version: 2, reason: 'not_home' } : { expected_version: 2 },
  ]);
const laneOf = async (tx: Tx, lead: string) =>
  (await tx.q<{ lane: string; stage: string }>('select lane, stage from public.v_leads where id = $1', [lead]))[0]!;

describe('the board keeps a marked order one day in "Zakaz" (B1.5)', () => {
  it('Uspeshka: in "Zakaz" for 24 hours from the mark, then in "Uspeshka"; the stage stays Zakaz', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { lead, order } = await onTheWay(tx);
      await mark(tx, order, 'delivered');
      await as(tx, U.operator);
      expect(await laneOf(tx, lead)).toEqual({ lane: 'confirmed', stage: 'confirmed' });
      const board = await kanbanLeads(tx, { pipeline: 'lidlar' }, 500);
      expect(board.confirmed.rows.map((r) => r.id)).toContain(lead);
      expect(board.won.rows.map((r) => r.id)).not.toContain(lead);
      // 23 hours later: still there.
      await raw(tx, `update public.orders set delivered_at = now() - interval '23 hours' where id = $1`, [order]);
      expect((await laneOf(tx, lead)).lane).toBe('confirmed');
      await raw(tx, `update public.orders set delivered_at = now() - interval '25 hours' where id = $1`, [order]);
      expect(await laneOf(tx, lead)).toEqual({ lane: 'won', stage: 'confirmed' });
      const won = await listLeads(tx, { pipeline: 'lidlar', stage: 'won' }, 1, 500);
      expect(won.rows.map((r) => r.id)).toContain(lead);
    });
  });

  it('Atkaz: in "Zakaz" for 24 hours, then in "Atkaz" (not "Qayta aloqa"); it can still be sent again', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { lead, order } = await onTheWay(tx);
      await mark(tx, order, 'returned');
      await as(tx, U.operator);
      expect((await laneOf(tx, lead)).lane).toBe('confirmed');
      await raw(tx, `update public.orders set returned_at = now() - interval '25 hours' where id = $1`, [order]);
      expect(await laneOf(tx, lead)).toEqual({ lane: 'refused', stage: 'confirmed' });
      const lost = await listLeads(tx, { pipeline: 'lidlar', stage: 'refused' }, 1, 500);
      expect(lost.rows.map((r) => r.id)).toContain(lead);
      const open = await listLeads(tx, { pipeline: 'lidlar', stage: 'callback' }, 1, 500);
      expect(open.rows.map((r) => r.id)).not.toContain(lead);
      // B1.4 stays: the logistics may send it to a courier again, and the card is back in "Zakaz".
      await as(tx, U.logistics);
      const [k] = await tx.q<{ id: string }>(
        'select id from public.couriers where is_active order by full_name limit 1',
      );
      await tx.q(`select public.set_order_delivery($1, 'with_courier', $2)`, [
        order,
        { expected_version: 3, courier_id: k!.id, delivery_date: tomorrow() },
      ]);
      await as(tx, U.operator);
      expect((await laneOf(tx, lead)).lane).toBe('confirmed');
    });
  });
});

describe('the "Buyurtmalar" page (B1.5)', () => {
  it('each sees only their orders: the operator their own, the ROP their room, the admin all, the logistics none', async () => {
    await asUser(db, U.operator, async (tx) => {
      const count = async (uid: string) => {
        await as(tx, uid);
        return (
          await tx.q<{ n: number; others: number }>(
            `select count(*)::int as n, count(*) filter (where owner_id is distinct from $1 and created_by is distinct from $1)::int as others
             from public.v_order_list`,
            [uid],
          )
        )[0]!;
      };
      const mine = await count(U.operator);
      expect(mine.n).toBeGreaterThan(0);
      expect(mine.others).toBe(0);
      const rop = await count(U.rop);
      const admin = await count(U.admin);
      expect(rop.n).toBeGreaterThanOrEqual(mine.n);
      expect(admin.n).toBeGreaterThanOrEqual(rop.n);
      expect((await count(U.logistics)).n).toBe(0);
    });
  });

  it('the numbers cover the whole filter: Uspeshka + Atkaz + on the way + the rest = all, tabs add up', async () => {
    await asUser(db, U.admin, async (tx) => {
      const { order } = await onTheWay(tx);
      await mark(tx, order, 'returned');
      await as(tx, U.admin);
      const f = month();
      const s = await orderSummary(tx, f);
      expect(s.count).toBeGreaterThan(0);
      expect(s.lost).toBeGreaterThan(0);
      const rest = ORDER_PARTS.filter((p) => p.steps).reduce((n, p) => n + s.parts[p.key], 0);
      expect(rest).toBe(s.count);
      expect(s.won + s.lost + s.process).toBe(s.count);
      expect(s.parts.hammasi).toBe(s.count);
      for (const p of ORDER_PARTS) {
        const rows = await listOrders(tx, f, p, 1, 1000);
        expect(rows.length, p.key).toBe(s.parts[p.key]);
      }
      const lost = await listOrders(tx, f, ORDER_PARTS[5], 1, 1000);
      expect(lost.find((r) => r.order_id === order)).toMatchObject({ step: 'lost', return_reason: 'not_home' });
      // A day range with nothing in it.
      expect((await orderSummary(tx, { from: '2020-01-01', to: '2020-01-02' })).count).toBe(0);
    });
  });
});

describe('the Atkaz notice in "Xabarlar" (B1.5)', () => {
  it('the operator gets the customer, what, how much, why and the courier; unread until "Hammasi o‘qildi"', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { lead, order } = await onTheWay(tx);
      await raw(tx, `update public.users set messages_seen_at = now() - interval '1 minute' where id = $1`, [
        U.operator,
      ]);
      await mark(tx, order, 'returned');
      await as(tx, U.operator);
      const me = { id: U.operator, role: 'operator' as const };
      const news = await loadNews(tx, me, []);
      const a = news.atkaz.find((x) => x.id === lead);
      const [{ total }] = (await tx.q<{ total: number }>(
        'select total::float8 as total from public.orders where id = $1',
        [order],
      )) as [{ total: number }];
      expect(a).toMatchObject({ reason: 'not_home', total, unread: true });
      expect(a!.items).toMatch(/× 2/);
      expect(a!.courier).toBeTruthy();
      expect(news.atkazUnseen).toBeGreaterThan(0);
      await raw(tx, `update public.users set messages_seen_at = now() + interval '1 second' where id = $1`, [
        U.operator,
      ]);
      const later = await loadNews(tx, me, []);
      expect(later.atkaz.find((x) => x.id === lead)?.unread).toBe(false);
      expect(later.atkazUnseen).toBe(0);
      // Another operator does not see it.
      await as(tx, U.operator2);
      const other = await loadNews(tx, { id: U.operator2, role: 'operator' }, []);
      expect(other.atkaz.find((x) => x.id === lead)).toBeUndefined();
    });
  });
});
