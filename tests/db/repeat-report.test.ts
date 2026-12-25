// B2.2 (docs/loyiha.md 17): repeat purchases and customer LTV — v_customer_value + repeat_report().
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { baseFilter, listCustomers } from '@/features/customers/queries';
import { leadCard } from '@/features/leads/queries';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

const M = 1_000_000;
let db: Driver;
let ids: { srcA: string; srcB: string; prodA: string; prodB: string };
const customer: Record<string, string> = {};
const lastLead: Record<string, string> = {};

beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    const [srcA, srcB] = await tx.q<{ id: string }>('select id from public.sources order by created_at limit 2');
    const [prodA, prodB] = await tx.q<{ id: string }>('select id from public.products order by sort limit 2');
    ids = { srcA: srcA!.id, srcB: srcB!.id, prodA: prodA!.id, prodB: prodB!.id };
    for (const [i, name] of ['A', 'B', 'C', 'D', 'E', 'F'].entries()) {
      const [c] = await tx.q<{ id: string }>(
        `insert into public.customers (full_name, phone_e164, region) values ($1, $2, $3) returning id`,
        [`LTV ${name}`, `+99897133880${i}`, name === 'B' ? null : 'Toshkent'],
      );
      customer[name] = c!.id;
    }
    // [customer, operator, order status, delivery state, delivered_at, total]
    const rows: [string, string, string, string, string, number][] = [
      ['A', U.operator, 'confirmed', 'delivered', '2039-12-10T08:00:00Z', 1 * M], // before the period: makes A's next one a repeat
      ['A', U.operator, 'confirmed', 'delivered', '2040-01-05T08:00:00Z', 2 * M],
      ['B', U.operator, 'canceled', 'delivered', '2039-12-01T08:00:00Z', 9 * M], // canceled by admin: not a purchase
      ['B', U.operator, 'confirmed', 'delivered', '2040-01-06T08:00:00Z', 4 * M],
      ['C', U.operator, 'confirmed', 'delivered', '2040-01-07T08:00:00Z', 1 * M],
      ['C', U.operator, 'confirmed', 'delivered', '2040-01-20T08:00:00Z', 2 * M],
      ['C', U.operator, 'confirmed', 'delivered', '2040-02-10T08:00:00Z', 5 * M], // after the period: only in LTV
      ['D', U.operator, 'confirmed', 'returned', '2040-01-08T08:00:00Z', 7 * M], // never bought
      ['E', U.operator2, 'confirmed', 'delivered', '2040-01-31T18:59:59Z', 6 * M], // 31 Jan 23:59:59 Tashkent
      ['F', U.operator2, 'confirmed', 'delivered', '2040-01-31T19:00:00Z', 8 * M], // 1 Feb 00:00 Tashkent: outside
    ];
    for (const [who, op, status, state, at, total] of rows) {
      const [l] = await tx.q<{ id: string }>(
        `insert into public.leads (customer_id, product_id, source_id, room_id, owner_id, stage, created_at, confirmed_at, closed_at)
         values ($1, $2, $3, (select room_id from public.users where id = $4), $4, 'confirmed', $5, $5, $5) returning id`,
        [customer[who], who === 'B' ? ids.prodB : ids.prodA, who === 'B' ? ids.srcB : ids.srcA, op, at],
      );
      lastLead[who] = l!.id;
      await tx.q(
        `insert into public.orders (lead_id, created_by, status, delivery_state, handed_at, delivered_at, confirmed_at, total, approval)
         values ($1, $2, $3, $4, $5, case when $4 = 'delivered' then $5::timestamptz end, $5::timestamptz - interval '1 day', $6, 'ok')`,
        [l!.id, op, status, state, at, total],
      );
    }
  });
});
afterAll(async () => {
  await db?.close();
});

interface Line {
  name: string;
  buyers: number;
  repeat_buyers: number;
  orders: number;
  repeat_orders: number;
  sum: number;
  repeat_sum: number;
  ltv_avg: number;
}
type Report = Record<'by_operator' | 'by_product' | 'by_source' | 'by_region', Line[]> & { totals: Line };

const report = (uid: string, source: string | null = null, product: string | null = null) =>
  asUser(db, uid, async (tx) => {
    const [r] = await tx.q<{ r: Report }>(`select public.repeat_report('2040-01-01', '2040-01-31', $1, $2) as r`, [
      source,
      product,
    ]);
    return r!.r;
  });

describe('repeat_report (B2.2)', () => {
  it('admin: buyers of the period, how many bought before, and what they paid in their whole life', async () => {
    const r = await report(U.admin);
    expect(r.totals).toEqual({
      name: 'Jami',
      buyers: 4, // A, B, C, E
      repeat_buyers: 2, // A (bought in December), C (twice in January)
      orders: 5,
      repeat_orders: 2,
      sum: 15 * M,
      repeat_sum: 4 * M,
      ltv_avg: 5_250_000, // (3 + 4 + 8 + 6) / 4
    });
  });

  it('by operator, product, source and region', async () => {
    const r = await report(U.admin);
    expect(r.by_operator).toHaveLength(2);
    expect(r.by_operator[0]).toMatchObject({ buyers: 3, repeat_buyers: 2, sum: 9 * M, ltv_avg: 5 * M });
    expect(r.by_operator[1]).toMatchObject({ buyers: 1, repeat_buyers: 0, sum: 6 * M, ltv_avg: 6 * M });
    expect(r.by_product.map((x) => x.buyers)).toEqual([3, 1]);
    expect(r.by_source.map((x) => x.buyers)).toEqual([3, 1]);
    expect(r.by_region.map((x) => [x.name, x.buyers])).toEqual([
      ['Toshkent', 3],
      ['Viloyat yozilmagan', 1],
    ]);
  });

  it('source and product filters narrow the buyers; LTV stays the customer’s whole life', async () => {
    expect((await report(U.admin, ids.srcB)).totals).toMatchObject({ buyers: 1, repeat_buyers: 0, ltv_avg: 4 * M });
    expect((await report(U.admin, null, ids.prodA)).totals).toMatchObject({ buyers: 3, repeat_buyers: 2 });
  });

  it('an operator sees only own customers; an empty period gives zeros', async () => {
    expect((await report(U.operator)).totals).toMatchObject({ buyers: 3, repeat_buyers: 2, sum: 9 * M });
    await asUser(db, U.admin, async (tx) => {
      const [r] = await tx.q<{ r: Report }>(`select public.repeat_report('2041-01-01', '2041-01-31') as r`);
      expect(r!.r.totals).toMatchObject({ buyers: 0, repeat_buyers: 0, orders: 0, sum: 0, ltv_avg: 0 });
      expect(r!.r.by_operator).toEqual([]);
    });
  });

  it('anonymous callers cannot read the report or the view', async () => {
    for (const sql of [
      `select public.repeat_report('2040-01-01', '2040-01-31')`,
      'select * from public.v_customer_value',
    ])
      await expect(
        db.tx(async (tx) => {
          await tx.q('set local role anon');
          await tx.q(sql);
        }),
      ).rejects.toThrow(/permission denied/);
  });
});

describe('customer LTV (v_customer_value)', () => {
  it('the lead card and the old-customer list show times bought and money paid; returned and canceled do not count', async () => {
    await asUser(db, U.operator, async (tx) => {
      expect((await leadCard(tx, lastLead.C!))!.value).toEqual({ deliveries: 3, ltv: 8 * M });
      expect((await leadCard(tx, lastLead.B!))!.value).toEqual({ deliveries: 1, ltv: 4 * M });
      expect((await leadCard(tx, lastLead.D!))!.value).toBeNull();
      const { rows } = await listCustomers(tx, { ...baseFilter({ q: 'LTV' }), onlyBuyers: true });
      expect(Object.fromEntries(rows.map((r) => [r.full_name, [r.deliveries, r.ltv]]))).toEqual({
        'LTV A': [2, 3 * M],
        'LTV B': [1, 4 * M],
        'LTV C': [3, 8 * M],
        'LTV D': [0, 0],
      });
    });
  });

  it('another operator’s customer is not visible', async () => {
    await asUser(db, U.operator2, async (tx) => {
      expect(await tx.q('select 1 from public.v_customer_value where customer_id = $1', [customer.C])).toEqual([]);
      expect(await tx.q('select 1 from public.v_customer_value where customer_id = $1', [customer.E])).toHaveLength(1);
    });
  });

  it('demo data has repeat buyers for both operators', async () => {
    for (const uid of [U.operator, U.operator2])
      await asUser(db, uid, async (tx) => {
        const [r] = await tx.q<{ n: number }>(
          `select count(*)::int as n from public.v_customer_value where deliveries > 1 and first_delivered_at < '2039-01-01'`,
        );
        expect(r!.n).toBeGreaterThan(0);
      });
  });
});
