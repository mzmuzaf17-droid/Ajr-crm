// B4.1 (docs/loyiha.md 17): ad spend per source and day; real cost per lead, confirmed and delivered order, ROMI.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_SOURCES, DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx((tx) => tx.exec('delete from public.ad_spend'));
});
afterAll(async () => {
  await db.close();
});

const FB = DEMO_SOURCES.facebook;
const save = async (tx: Tx, source: string, from: string, to: string, total: number, replace = false) =>
  (
    await tx.q<{ n: number }>('select public.save_ad_spend($1, $2, $3, $4, $5) as n', [
      source,
      from,
      to,
      total,
      replace,
    ])
  )[0]!.n;
const days = (tx: Tx) =>
  tx.q<{ day: string; amount: string }>('select day::text, amount from public.ad_spend order by day');

interface Line {
  key: string | null;
  spend: number;
  spend_days: number;
  leads: number;
  confirmed: number;
  delivered: number;
  delivered_sum: number;
  cost_lead: number | null;
  cost_confirmed: number | null;
  cost_delivered: number | null;
  romi: number | null;
}
interface Report {
  days: number;
  paid: Line;
  all: Line;
  rows: Line[];
}
const report = async (tx: Tx, from: string, to: string) =>
  (await tx.q<{ r: Report }>('select public.ad_report($1, $2) as r', [from, to]))[0]!.r;

describe('save_ad_spend', () => {
  it('writes one day', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      expect(await save(tx, FB, '2026-01-05', '2026-01-05', 250_000)).toBe(1);
      expect((await days(tx)).map((x) => [x.day, Number(x.amount)])).toEqual([['2026-01-05', 250_000]]);
    }));

  it('splits a period over its days without losing a so‘m', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      expect(await save(tx, FB, '2026-01-05', '2026-01-07', 1_000_000)).toBe(3);
      expect((await days(tx)).map((x) => Number(x.amount))).toEqual([333_334, 333_333, 333_333]);
    }));

  it('does not replace a written day until told to', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      await save(tx, FB, '2026-01-05', '2026-01-05', 100);
      await tx.exec('savepoint s');
      await expect(save(tx, FB, '2026-01-04', '2026-01-06', 900)).rejects.toThrow('SPEND_EXISTS');
      await tx.exec('rollback to savepoint s');
      expect(await save(tx, FB, '2026-01-04', '2026-01-06', 900, true)).toBe(3);
      expect((await days(tx)).map((x) => Number(x.amount))).toEqual([300, 300, 300]);
      // Another source on the same day is its own row.
      expect(await save(tx, DEMO_SOURCES.instagram, '2026-01-05', '2026-01-05', 50)).toBe(1);
    }));

  it('0 so‘m is a real answer: no ads that day', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      expect(await save(tx, FB, '2026-01-05', '2026-01-05', 0)).toBe(1);
      expect(await days(tx)).toHaveLength(1);
    }));

  it.each([
    ['BAD_PERIOD', FB, '2026-01-07', '2026-01-05', 100],
    ['BAD_PERIOD', FB, '2026-01-01', '2026-06-01', 100],
    ['BAD_PERIOD', FB, '1999-01-01', '1999-01-01', 100],
    ['BAD_DATE', FB, '2199-01-01', '2199-01-01', 100],
    ['BAD_AMOUNT', FB, '2026-01-05', '2026-01-05', -1],
    ['BAD_AMOUNT', FB, '2026-01-05', '2026-01-05', 10_000_000_001],
    ['BAD_SOURCE', '00000000-0000-4000-8000-00000000dead', '2026-01-05', '2026-01-05', 100],
  ])('%s', (code, source, from, to, total) =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(save(tx, source, from, to, total)).rejects.toThrow(code);
    }),
  );

  it('deletes one written day', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      await save(tx, FB, '2026-01-05', '2026-01-06', 200);
      await tx.q('select public.delete_ad_spend($1, $2)', [FB, '2026-01-05']);
      expect((await days(tx)).map((x) => x.day)).toEqual(['2026-01-06']);
      await expect(tx.q('select public.delete_ad_spend($1, $2)', [FB, '2026-01-05'])).rejects.toThrow('NOT_FOUND');
    }));

  /** One written day, then the worker looks. */
  const look = async (tx: Tx, uid: string) => {
    await tx.q('insert into public.ad_spend (source_id, day, amount) values ($1, $2, 100)', [FB, '2026-01-05']);
    await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
    await tx.exec('set local role authenticated');
  };

  it.each([
    ['operator', DEMO_USERS.operator],
    ['rop', DEMO_USERS.rop],
  ])('%s cannot write or delete the spend', async (_, uid) => {
    await asUser(db, uid, async (tx) => {
      await expect(save(tx, FB, '2026-01-05', '2026-01-05', 100)).rejects.toThrow('FORBIDDEN');
    });
    await asUser(db, uid, async (tx) => {
      await expect(tx.q('select public.delete_ad_spend($1, $2)', [FB, '2026-01-05'])).rejects.toThrow('FORBIDDEN');
    });
  });

  it('a ROP reads the spend and the report', () =>
    asOwner(db, async (tx) => {
      await look(tx, DEMO_USERS.rop);
      expect(await days(tx)).toHaveLength(1);
      expect((await report(tx, '2026-01-01', '2026-01-31')).all.spend).toBe(100);
    }));

  it('an operator reads neither', () =>
    asOwner(db, async (tx) => {
      await look(tx, DEMO_USERS.operator);
      expect(await days(tx)).toEqual([]);
      await expect(report(tx, '2026-01-01', '2026-01-31')).rejects.toThrow('FORBIDDEN');
    }));

  it('is closed to a visitor who is not signed in', async () => {
    for (const q of [
      'select * from public.ad_spend',
      `select public.ad_report('2026-01-01', '2026-01-31')`,
      `select public.save_ad_spend('${FB}', '2026-01-05', '2026-01-05', 1)`,
      `select public.delete_ad_spend('${FB}', '2026-01-05')`,
    ])
      await asOwner(db, async (tx) => {
        await tx.exec('set local role anon');
        await expect(tx.q(q)).rejects.toThrow(/permission denied/);
      });
  });

  it('an older demo moves to today together with its spend', () =>
    asOwner(db, async (tx) => {
      await tx.q(
        `insert into public.ad_spend (source_id, day, amount) values ($1, '2026-01-05', 1), ($1, '2026-01-06', 2)`,
        [FB],
      );
      await tx.q(`select app_private.demo_shift_time('1 day')`);
      expect((await days(tx)).map((x) => x.day)).toEqual(['2026-01-06', '2026-01-07']);
    }));

  it('nobody writes the table directly', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(
        tx.q('insert into public.ad_spend (source_id, day, amount) values ($1, $2, 1)', [FB, '2026-01-05']),
      ).rejects.toThrow(/permission denied/);
    }));
});

describe('ad_report', () => {
  /** Four Facebook leads on one old day: delivered, returned, only confirmed, refused. Plus one free lead. */
  async function scene(tx: Tx) {
    const day = '2025-03-10';
    const [o] = await tx.q<{ c: string; room: string; p: string }>(
      `select (select id from public.customers limit 1) as c, (select room_id from public.leads limit 1) as room,
              (select id from public.products limit 1) as p`,
    );
    const lead = async (source: string, at: string, stage: string, pipeline = 'lidlar') =>
      (
        await tx.q<{ id: string }>(
          `insert into public.leads (customer_id, product_id, source_id, room_id, stage, pipeline, created_at, confirmed_at, closed_at)
           values ($1, $2, $3, $4, $5::public.lead_stage, $6, $7::timestamptz, case when $5 = 'confirmed' then $7::timestamptz end, $7::timestamptz) returning id`,
          [o!.c, o!.p, source, o!.room, stage, pipeline, at],
        )
      )[0]!.id;
    const order = (id: string, total: number, state: string | null) =>
      tx.q(
        `insert into public.orders (lead_id, total, approval, confirmed_at, delivery_state, handed_at, delivered_at, returned_at, return_reason, courier_id, delivery_date)
         select $1, $2, 'ok', '2025-03-11 10:00+05', $3::text,
           case when $3::text is not null then timestamptz '2025-03-12 10:00+05' end,
           case when $3 = 'delivered' then timestamptz '2025-04-02 10:00+05' end,
           case when $3 = 'returned' then timestamptz '2025-03-13 10:00+05' end,
           case when $3 = 'returned' then 'refused' end,
           case when $3::text is not null then (select id from public.couriers limit 1) end, '2025-03-12'`,
        [id, total, state],
      );
    // 00:30 and 23:30 in Tashkent are both 10 March.
    await order(await lead(FB, '2025-03-10 00:30+05', 'confirmed'), 950_000, 'delivered');
    await order(await lead(FB, '2025-03-10 23:30+05', 'confirmed'), 400_000, 'returned');
    await order(await lead(FB, '2025-03-10 12:00+05', 'confirmed'), 400_000, null);
    await lead(FB, '2025-03-10 13:00+05', 'refused');
    await lead(FB, '2025-03-11 00:30+05', 'refused'); // the next day
    await order(await lead(DEMO_SOURCES.manual, '2025-03-10 12:00+05', 'confirmed'), 700_000, 'delivered');
    // An old customer called again from "Baza" costs no ads.
    await lead(FB, '2025-03-10 12:00+05', 'refused', 'baza');
    await tx.q(`insert into public.ad_spend (source_id, day, amount) values ($1, $2, 500000), ($1, '2025-03-12', 9)`, [
      FB,
      day,
    ]);
    await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: DEMO_USERS.admin })]);
    await tx.exec('set local role authenticated');
    return day;
  }

  it('counts what the leads of the period became, by today', () =>
    asOwner(db, async (tx) => {
      const day = await scene(tx);
      const r = await report(tx, day, day);
      expect(r.days).toBe(1);
      expect(r.rows.map((x) => x.key)).toEqual([FB, DEMO_SOURCES.manual]);
      expect(r.rows[0]).toMatchObject({
        spend: 500_000,
        spend_days: 1,
        leads: 4,
        confirmed: 3,
        delivered: 1,
        delivered_sum: 950_000,
        cost_lead: 125_000,
        cost_confirmed: 166_667,
        cost_delivered: 500_000,
        romi: 90,
      });
    }));

  it('a source without spend has no cost and does not make the ads look cheaper', () =>
    asOwner(db, async (tx) => {
      const day = await scene(tx);
      const r = await report(tx, day, day);
      expect(r.rows[1]).toMatchObject({ spend: 0, leads: 1, cost_lead: null, cost_delivered: null, romi: null });
      expect(r.paid).toMatchObject({ spend: 500_000, leads: 4, delivered: 1, cost_lead: 125_000, romi: 90 });
      expect(r.all).toMatchObject({ spend: 500_000, leads: 5, delivered: 2, delivered_sum: 1_650_000 });
    }));

  it('spend without a single delivered order: no price per order, ROMI −100 %', () =>
    asOwner(db, async (tx) => {
      await scene(tx);
      const r = await report(tx, '2025-03-12', '2025-03-12');
      expect(r.rows).toHaveLength(1);
      expect(r.paid).toMatchObject({ spend: 9, leads: 0, cost_lead: null, cost_delivered: null, romi: -100 });
    }));

  it('an empty period is all zeros', () =>
    asUser(db, DEMO_USERS.admin, async (tx) => {
      const r = await report(tx, '2020-01-01', '2020-01-31');
      expect(r).toMatchObject({ days: 31, rows: [], paid: { spend: 0, leads: 0, romi: null }, all: { leads: 0 } });
    }));
});
