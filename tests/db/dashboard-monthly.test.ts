import { expect, it } from 'vitest';
import { loadMonthlyDashboard, retainedPercent } from '@/features/dashboard/monthly';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

it('uses Tashkent month, order-based retention, distinct new leads, and signed-in scope', async () => {
  const db = await freshDb();
  try {
    const makeLead = (user: string, i: number) =>
      db.tx(async (tx) => {
        await tx.q('select set_config($1, $2, true)', ['request.jwt.claims', JSON.stringify({ sub: user })]);
        await tx.q('set local role authenticated');
        const [r] = await tx.q<{ l: { id: string } }>('select public.create_lead($1) as l', [
          { full_name: `Sample ${i}`, phone: `97 122 88 ${10 + i}` },
        ]);
        return r!.l.id;
      });
    const [a, b, c, base, hidden] = await Promise.all([
      makeLead(U.operator, 1),
      makeLead(U.operator, 2),
      makeLead(U.operator, 3),
      makeLead(U.operator, 4),
      makeLead(U.operator2, 5),
    ]);
    await db.tx((tx) =>
      tx.q(
        "update public.leads set created_at = '2039-12-31 19:02Z', pipeline = case when id = $2 then 'baza' else 'lidlar' end where id=any($1::uuid[])",
        [[a, b, c, base, hidden], base],
      ),
    );
    const now = new Date('2040-01-01T21:00:00Z');
    const get = (demo = false) => asUser(db, U.operator, (tx) => loadMonthlyDashboard(tx, demo, now));
    expect(await get()).toMatchObject({
      month: '2040-01-01',
      leads: 3,
      orders: 0,
      delivered: null,
      placed_sum: 0,
      delivered_sum: null,
      leads_delivered: null,
    });
    expect(await get(true)).toMatchObject({ orders: 0, delivered: 0, delivered_sum: 0, leads_delivered: 0 });
    expect(retainedPercent(null, 9)).toBeNull();
    expect(retainedPercent(0, 0)).toBeNull();

    await db.tx(async (tx) => {
      // Simulate the optional recorded-delivery schema, without shipping a migration.
      await tx.exec('alter table public.orders add column delivery_state text');
      const cases = [
        [a, 'canceled', 'delivered', '2039-12-31T19:15:00Z', 10_000_000],
        [a, 'confirmed', 'delivered', '2040-01-01T19:00:00Z', 80_000_000],
        [base, 'confirmed', 'returned', '2039-12-31T20:00:00Z', 5_000_000],
        [c, 'confirmed', null, '2040-01-01T19:30:00Z', 5_000_000],
        [hidden, 'confirmed', 'delivered', '2040-01-01T19:45:00Z', 160_000_000],
        [b, 'canceled', null, '2039-12-31T18:59:59Z', 170_000_000],
        [b, 'confirmed', 'delivered', '2040-01-01T21:00:01Z', 180_000_000],
      ];
      for (const [id, status, outcome, at, total] of cases) {
        await tx.q(
          'insert into public.orders (lead_id,total,status,delivery_state,confirmed_at) values ($1,$5,$2,$3,$4)',
          [id, status, outcome, at, total],
        );
      }
    });
    const data = await get();
    expect(data).toEqual({
      month: '2040-01-01',
      leads: 3,
      orders: 4,
      placed_sum: 100_000_000,
      delivered_sum: 80_000_000,
      delivered: 1,
      resolved: 3,
      leads_ordered: 2,
      leads_delivered: 1,
      daily: [
        { day: '2040-01-01', orders: 2, placed_sum: 15_000_000, delivered_sum: 0 },
        { day: '2040-01-02', orders: 2, placed_sum: 85_000_000, delivered_sum: 80_000_000 },
      ],
    });
    expect(retainedPercent(data.delivered_sum, data.placed_sum)).toBe(80);
    expect(retainedPercent(2, 3)).toBe(66.7);
  } finally {
    await db.close();
  }
});
