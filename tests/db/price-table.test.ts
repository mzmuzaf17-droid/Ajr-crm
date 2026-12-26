// B2.3 (docs/loyiha.md 4.6): three price tables, Standard, Lead and Baza. The table's sum is worked out here and kept
// with the order, so the ROP sees what was given away.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PRICE_FORMATS, tableTotal, type PriceTable } from '@/features/leads/prices';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

const LOGIST = '00000000-0000-4000-8000-0000000000f9';
let db: Driver;
let products: { id: string; price: number }[] = [];
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.q(`insert into public.users (id, login, full_name, role) values ($1, 'logist9', 'Logist', 'logistics')`, [
      LOGIST,
    ]);
    products = await tx.q('select id, price::float8 as price from public.products order by sort');
  });
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}
const table = async (tx: Tx) =>
  (await tx.q<{ v: PriceTable }>(`select value as v from public.settings where key = 'prices'`))[0]?.v;

/** Lines of the first products, one number of pieces each, sharing `total`. */
const items = (total: number, ...qty: number[]) =>
  qty.map((q, i) => ({ product_id: products[i]!.id, qty: q, price: i ? 1000 : total - 1000 * (qty.length - 1) }));

let n = 0;
async function place(tx: Tx, order: object, pipeline: 'lidlar' | 'baza' = 'lidlar') {
  const [r] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
    { full_name: 'Narx sinov', phone: `97 004 71 ${10 + n++}` },
  ]);
  const lead = r!.r.id;
  if (pipeline === 'baza') {
    await tx.exec('reset role');
    await tx.q(`update public.leads set pipeline = 'baza' where id = $1`, [lead]);
    await tx.exec('set local role authenticated');
  }
  await tx.q(`select public.change_stage($1, 'confirmed', $2)`, [
    lead,
    { order: { address: 'Chilonzor 5', ...order } },
  ]);
  return lead;
}
interface Desk {
  order_id: string;
  approval: string;
  delivery_version: number;
  total: number;
  price_format: string | null;
  table_total: number | null;
  pipeline: string;
}
const desk = async (tx: Tx, lead: string) =>
  (
    await tx.q<Desk>(
      `select order_id, approval, delivery_version, total::float8 as total, price_format, table_total::float8 as table_total, pipeline
       from public.v_order_desk where lead_id = $1`,
      [lead],
    )
  )[0]!;

describe('the price table', () => {
  it('starts with the prices Muzaffar gave', async () => {
    await asUser(db, U.operator, async (tx) => {
      expect(await table(tx)).toEqual({
        standard: { totals: [600_000, 900_000, 1_000_000, 1_200_000, 1_400_000], above: 230_000 },
        lead: { totals: [700_000, 1_000_000, 1_200_000, 1_350_000, 1_500_000], above: 250_000 },
        baza: { totals: [550_000, 800_000, 950_000, 1_150_000, 1_350_000], above: 225_000 },
      });
    });
  });

  it('gives the same sum in the database and in the order window', async () => {
    await asOwner(db, async (tx) => {
      const prices = (await table(tx))!;
      for (const f of PRICE_FORMATS)
        for (let qty = 2; qty <= 12; qty++) {
          const [r] = await tx.q<{ v: number }>('select app_private.table_price($1, $2)::float8 as v', [f, qty]);
          expect(r!.v, `${f} × ${qty}`).toBe(tableTotal(prices, f, [{ qty, price: 400_000 }]));
        }
    });
  });

  it('is not shown to the logistics', async () => {
    await asUser(db, LOGIST, async (tx) => {
      expect(await table(tx)).toBeUndefined();
    });
  });
});

describe('an order', () => {
  it('counts the pieces of all products together and takes the Lead table for a lead', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { items: items(1_200_000, 2, 2) });
      expect(await desk(tx, lead)).toMatchObject({ total: 1_200_000, price_format: 'lead', table_total: 1_200_000 });
    });
  });

  it('takes the Baza table for a client of the Baza', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { items: items(950_000, 4) }, 'baza');
      expect(await desk(tx, lead)).toMatchObject({ price_format: 'baza', table_total: 950_000, pipeline: 'baza' });
    });
  });

  it('keeps the table the operator chose; one piece costs what the product costs', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { price_format: 'standard', items: items(1_610_000, 7) });
      expect(await desk(tx, lead)).toMatchObject({ price_format: 'standard', table_total: 1_610_000 });
      const one = await place(tx, { price_format: 'baza', items: items(400_000, 1) });
      expect(await desk(tx, one)).toMatchObject({ price_format: 'baza', table_total: products[0]!.price });
      await fails(tx, () => place(tx, { price_format: 'optom', items: items(400_000, 1) }), /BAD_PRICE_FORMAT/);
    });
  });

  it('may be cheaper than the table: the ROP sees it and decides', async () => {
    await asUser(db, U.operator, async (tx) => {
      // What the browser says about the table is not believed.
      const lead = await place(tx, { items: items(600_000, 2), table_total: 600_000 });
      await as(tx, U.rop);
      expect(await desk(tx, lead)).toMatchObject({
        approval: 'waiting',
        total: 600_000,
        price_format: 'lead',
        table_total: 700_000,
      });
    });
  });

  it('is counted again when it is corrected', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { price_format: 'standard', items: items(600_000, 2) });
      const first = await desk(tx, lead);
      const fix = (version: number, extra: object) =>
        tx.q('select public.update_order($1, $2)', [
          first.order_id,
          { address: 'Chilonzor 5', expected_version: version, ...extra },
        ]);
      // An open page of the old version says nothing about the table: the chosen one stays.
      await fix(first.delivery_version, { items: items(900_000, 2, 1) });
      const second = await desk(tx, lead);
      expect(second).toMatchObject({ total: 900_000, price_format: 'standard', table_total: 900_000 });
      await fix(second.delivery_version, { items: items(900_000, 2, 1), price_format: 'lead' });
      expect(await desk(tx, lead)).toMatchObject({ price_format: 'lead', table_total: 1_000_000 });
    });
  });
});

describe('what the ROP saw stays true', () => {
  const setLead2 = async (tx: Tx, sum: number) => {
    await as(tx, U.admin);
    const t = (await table(tx))!;
    t.lead.totals[0] = sum;
    await tx.q('select public.admin_set_prices($1)', [t]);
    await as(tx, U.operator);
  };

  it('an order sent again after an Atkaz without a change keeps its table and its difference', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { items: items(550_000, 2) });
      const o = await desk(tx, lead);
      await as(tx, U.rop);
      await tx.q('select public.review_order($1, true, $2)', [o.order_id, { expected_version: 0 }]);
      await tx.exec('reset role');
      await tx.q(
        `update public.orders set delivery_state = 'returned', returned_at = now(), return_reason = 'changed_mind' where id = $1`,
        [o.order_id],
      );
      await tx.exec('set local role authenticated');
      await setLead2(tx, 560_000);
      // The same sum called "Baza" would hide what the ROP agreed to.
      await tx.q('select public.update_order($1, $2)', [
        o.order_id,
        { address: 'Chilonzor 5', expected_version: 1, items: items(550_000, 2), price_format: 'baza' },
      ]);
      expect(await desk(tx, lead)).toMatchObject({ approval: 'ok', price_format: 'lead', table_total: 700_000 });
    });
  });

  it('a new address does not count the order by a newer table; a new number of pieces does', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await place(tx, { items: items(700_000, 2) });
      const o = await desk(tx, lead);
      await setLead2(tx, 720_000);
      const fix = (version: number, list: object[]) =>
        tx.q('select public.update_order($1, $2)', [
          o.order_id,
          { address: 'Yunusobod 4', expected_version: version, items: list, price_format: 'lead' },
        ]);
      await fix(0, items(700_000, 2));
      expect((await desk(tx, lead)).table_total).toBe(700_000);
      await fix(1, items(1_000_000, 3));
      expect((await desk(tx, lead)).table_total).toBe(1_000_000);
      await fix(2, items(720_000, 2));
      expect((await desk(tx, lead)).table_total).toBe(720_000);
    });
  });
});

describe('admin_set_prices', () => {
  const set = (tx: Tx, p: unknown) => tx.q('select public.admin_set_prices($1::jsonb)', [JSON.stringify(p)]);

  it('changes the table for new orders; an order written before keeps its own', async () => {
    await asUser(db, U.operator, async (tx) => {
      const old = await place(tx, { items: items(700_000, 2) });
      const prices = (await table(tx))!;
      const next = { ...prices, lead: { totals: [720_000, ...prices.lead.totals.slice(1)], above: 260_000 } };
      await as(tx, U.admin);
      await set(tx, { ...next, extra: 1 });
      expect(await table(tx)).toEqual(next);
      await as(tx, U.operator);
      expect((await desk(tx, old)).table_total).toBe(700_000);
      const fresh = await place(tx, { items: items(720_000, 2) });
      expect((await desk(tx, fresh)).table_total).toBe(720_000);
      const many = await place(tx, { items: items(1_820_000, 7) });
      expect((await desk(tx, many)).table_total).toBe(1_820_000);
    });
  });

  it('is for the admin only', async () => {
    for (const who of [U.operator, U.rop, LOGIST])
      await asUser(db, who, async (tx) => {
        await fails(tx, () => set(tx, {}), /FORBIDDEN/);
      });
  });

  it('refuses a half-filled table, a wrong number and a bigger order that costs less', async () => {
    await asUser(db, U.admin, async (tx) => {
      const ok = (await table(tx))!;
      const lead = (totals: unknown, above: unknown = 250_000) => ({ ...ok, lead: { totals, above } });
      const bad = (p: unknown, re = /BAD_PRICE/) => fails(tx, () => set(tx, p), re);
      await bad(null);
      await bad([]);
      await bad({ standard: ok.standard, lead: ok.lead });
      await bad(lead([700_000, 1_000_000, 1_200_000, 1_350_000]));
      await bad(lead([700_000, 1_000_000, 1_200_000, 1_350_000, 1_500_000, 1_600_000]));
      await bad(lead('700000'));
      await bad(lead([700_000, null, 1_200_000, 1_350_000, 1_500_000]));
      await bad(lead([0, 1_000_000, 1_200_000, 1_350_000, 1_500_000]));
      await bad(lead([700_000.5, 1_000_000, 1_200_000, 1_350_000, 1_500_000]));
      await bad(lead([700_000, 1_000_000, 1_200_000, 1_350_000, 1e30]));
      await bad(lead(ok.lead.totals, '250000'));
      // A zero left out: 3 pieces for 100 000.
      await bad(lead([700_000, 100_000, 1_200_000, 1_350_000, 1_500_000]), /Lead: 3 dona/);
      await bad(lead(ok.lead.totals, 25_000), /Lead: 7 dona/);
      await bad(lead([70_000, ...ok.lead.totals.slice(1)]), /Lead: 2 dona 1 donadan arzon/);
      expect(await table(tx)).toEqual(ok);
    });
  });

  it('keeps whole numbers however they were written', async () => {
    await asUser(db, U.admin, async (tx) => {
      const text = JSON.stringify(await table(tx))
        .replace('700000', '700000.0')
        .replace('250000}', '250000.00}');
      await tx.q('select public.admin_set_prices($1::text::jsonb)', [text]);
      await as(tx, U.operator);
      expect((await desk(tx, await place(tx, { items: items(700_000, 2) }))).table_total).toBe(700_000);
      expect((await desk(tx, await place(tx, { items: items(1_750_000, 7) }))).table_total).toBe(1_750_000);
    });
  });
});
