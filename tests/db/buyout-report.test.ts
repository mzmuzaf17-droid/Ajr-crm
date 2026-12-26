// B1.3 (docs/loyiha.md 17): buyout (vykup) report — v_order_outcomes + buyout_report().
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
let ids: { srcA: string; srcB: string; prodA: string; prodB: string; kA: string; kB: string };

const M = 1_000_000;

beforeAll(async () => {
  db = await freshDb();
  const makeLead = (user: string, i: number) =>
    db.tx(async (tx) => {
      await tx.q('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify({ sub: user })]);
      await tx.q('set local role authenticated');
      const [r] = await tx.q<{ l: { id: string } }>('select public.create_lead($1) as l', [
        { full_name: `Vykup ${i}`, phone: `97 133 77 ${10 + i}` },
      ]);
      return r!.l.id;
    });
  const leads: string[] = [];
  for (let i = 1; i <= 7; i++) leads.push(await makeLead(i === 6 ? U.operator2 : U.operator, i));
  await db.tx(async (tx) => {
    const [srcA, srcB] = await tx.q<{ id: string }>('select id from public.sources order by created_at limit 2');
    const [prodA, prodB] = await tx.q<{ id: string }>('select id from public.products order by sort limit 2');
    const [kA] = await tx.q<{ id: string }>(
      `insert into public.couriers (full_name, phone) values ('Vykup kuryer A', '+998990001001') returning id`,
    );
    const [kB] = await tx.q<{ id: string }>(
      `insert into public.couriers (full_name, phone) values ('Vykup kuryer B', '+998990001002') returning id`,
    );
    ids = { srcA: srcA!.id, srcB: srcB!.id, prodA: prodA!.id, prodB: prodB!.id, kA: kA!.id, kB: kB!.id };
    // Leads 1–4 and 6: source A, product A, Toshkent; lead 5: source B, product B, no region.
    await tx.q(`update public.leads set source_id = $2, product_id = $3 where id = any($1::uuid[])`, [
      [leads[0], leads[1], leads[2], leads[3], leads[5], leads[6]],
      ids.srcA,
      ids.prodA,
    ]);
    await tx.q(`update public.leads set source_id = $2, product_id = $3 where id = $1`, [
      leads[4],
      ids.srcB,
      ids.prodB,
    ]);
    await tx.q(
      `update public.customers set region = case when id = (select customer_id from public.leads where id = $2) then null else 'Toshkent' end
       where id in (select customer_id from public.leads where id = any($1::uuid[]))`,
      [leads, leads[4]],
    );
    // [lead, operator, status, delivery_state, courier, handed, confirmed_at, total]
    const rows: [string, string, string, string | null, string | null, boolean, string, number][] = [
      [leads[0]!, U.operator, 'confirmed', 'delivered', ids.kA, true, '2039-12-31T19:00:00Z', 1 * M], // 1 Jan 00:00 Tashkent
      [leads[1]!, U.operator, 'confirmed', 'returned', ids.kA, true, '2040-01-05T08:00:00Z', 2 * M],
      [leads[2]!, U.operator, 'confirmed', 'with_courier', ids.kB, true, '2040-01-06T08:00:00Z', 3 * M],
      [leads[3]!, U.operator, 'confirmed', 'canceled', ids.kB, true, '2040-01-07T08:00:00Z', 4 * M], // returned, then canceled
      [leads[4]!, U.operator, 'confirmed', null, null, false, '2040-01-08T08:00:00Z', 5 * M], // not sent yet
      [leads[5]!, U.operator2, 'confirmed', 'delivered', ids.kA, true, '2040-01-09T08:00:00Z', 50 * M],
      [leads[6]!, U.operator, 'canceled', null, null, false, '2040-01-10T08:00:00Z', 7 * M], // order canceled: not counted
      [leads[6]!, U.operator, 'confirmed', 'delivered', ids.kA, true, '2039-12-31T18:59:59Z', 9 * M], // 31 Dec: outside
    ];
    for (const [lead, op, status, state, courier, handed, at, total] of rows) {
      await tx.q(
        `insert into public.orders (lead_id, created_by, status, delivery_state, courier_id, handed_at, confirmed_at, total, approval)
         values ($1, $2, $3, $4, $5, case when $6::boolean then $7::timestamptz + interval '1 day' end, $7, $8, 'ok')`,
        [lead, op, status, state, courier, handed, at, total],
      );
    }
  });
});
afterAll(async () => {
  await db?.close();
});

interface Line {
  name: string;
  orders: number;
  confirmed_sum: number;
  handed: number;
  delivered: number;
  delivered_sum: number;
  returned: number;
  in_transit: number;
  pay_confirmed?: number;
  pay_delivered?: number;
}
interface Report {
  totals: Line & { not_sent: number };
  by_operator: Line[];
  by_product: Line[];
  by_source: Line[];
  by_region: Line[];
  by_courier: Line[];
}

const report = (uid: string, source: string | null = null, product: string | null = null) =>
  asUser(db, uid, async (tx) => {
    const [r] = await tx.q<{ r: Report }>(`select public.buyout_report('2040-01-01', '2040-01-31', $1, $2) as r`, [
      source,
      product,
    ]);
    return r!.r;
  });

const byName = (rows: Line[], name: string) => rows.find((r) => r.name === name);

describe('buyout_report (B1.3)', () => {
  it('admin: totals over the whole filter — handed = delivered + returned + on the way; canceled orders and other days are left out', async () => {
    const r = await report(U.admin);
    expect(r.totals).toEqual({
      name: 'Jami',
      orders: 6,
      confirmed_sum: 65 * M,
      handed: 5,
      delivered: 2,
      delivered_sum: 51 * M,
      returned: 2,
      in_transit: 1,
      not_sent: 1,
    });
  });

  it('by operator: confirmed and delivered sums side by side, pay on both bases (10 % + 1 mln for each full 40 mln)', async () => {
    const r = await report(U.admin);
    expect(r.by_operator).toHaveLength(2);
    const op = r.by_operator.find((x) => x.orders === 5)!;
    expect(op).toMatchObject({
      confirmed_sum: 15 * M,
      handed: 4,
      delivered: 1,
      delivered_sum: 1 * M,
      returned: 2,
      in_transit: 1,
      pay_confirmed: 1_500_000,
      pay_delivered: 100_000,
    });
    const op2 = r.by_operator.find((x) => x.orders === 1)!;
    expect(op2).toMatchObject({
      confirmed_sum: 50 * M,
      delivered_sum: 50 * M,
      pay_confirmed: 6 * M,
      pay_delivered: 6 * M,
    });
    // Rows come biggest first.
    expect(r.by_operator[0]!.confirmed_sum).toBe(50 * M);
  });

  it('by courier, region, source and product', async () => {
    const r = await report(U.admin);
    expect(byName(r.by_courier, 'Vykup kuryer A')).toMatchObject({
      handed: 3,
      delivered: 2,
      returned: 1,
      delivered_sum: 51 * M,
    });
    expect(byName(r.by_courier, 'Vykup kuryer B')).toMatchObject({
      handed: 2,
      delivered: 0,
      returned: 1,
      in_transit: 1,
    });
    expect(r.by_courier).toHaveLength(2); // not-sent orders have no courier
    expect(byName(r.by_region, 'Toshkent')).toMatchObject({ orders: 5, handed: 5, delivered: 2 });
    expect(byName(r.by_region, 'Viloyat yozilmagan')).toMatchObject({ orders: 1, handed: 0 });
    expect(r.by_source.map((x) => x.orders).sort()).toEqual([1, 5]);
    expect(r.by_product.map((x) => x.orders).sort()).toEqual([1, 5]);
  });

  it('source and product filters narrow every number', async () => {
    const r = await report(U.admin, ids.srcB);
    expect(r.totals).toMatchObject({ orders: 1, confirmed_sum: 5 * M, handed: 0, not_sent: 1 });
    const p = await report(U.admin, null, ids.prodA);
    expect(p.totals).toMatchObject({ orders: 5, handed: 5, delivered: 2 });
  });

  it('an operator sees only own orders (RLS of the caller)', async () => {
    const r = await report(U.operator);
    expect(r.totals).toMatchObject({ orders: 5, confirmed_sum: 15 * M, delivered: 1 });
    expect(r.by_operator).toHaveLength(1);
  });

  it('anonymous callers cannot read it', async () => {
    await expect(
      db.tx(async (tx) => {
        await tx.q('set local role anon');
        await tx.q(`select public.buyout_report('2040-01-01', '2040-01-31')`);
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
