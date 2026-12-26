// B2.3 (docs/loyiha.md 17): a card opened by hand in "Baza" gets the cheap Baza table. The ROP is told when the client
// has not bought here before, wherever the earlier order was made.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

const LOGIST = '00000000-0000-4000-8000-0000000000f9';
const ROP2 = '00000000-0000-4000-8000-0000000000fa';
const ROOM2 = '00000000-0000-4000-8000-0000000000e2';
let db: Driver;
let product = '';
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.q(`insert into public.rooms (id, name) values ($1, '2-xona')`, [ROOM2]);
    await tx.q(
      `insert into public.users (id, login, full_name, role, room_id) values
         ($1, 'logist9', 'Logist', 'logistics', null), ($2, 'rop9', 'Rop Ikki', 'rop', $3)`,
      [LOGIST, ROP2, ROOM2],
    );
    product = (await tx.q<{ id: string }>('select id from public.products order by sort limit 1'))[0]!.id;
  });
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
const PHONE = '97 004 72 11';
const place = async (tx: Tx, lead: string) => {
  await tx.q(`select public.change_stage($1, 'confirmed', $2)`, [
    lead,
    { order: { address: 'Chilonzor 5', items: [{ product_id: product, qty: 2, price: 550_000 }] } },
  ]);
  const [o] = await tx.q<{ id: string }>(`select id from public.orders where lead_id = $1 and status = 'confirmed'`, [
    lead,
  ]);
  return o!.id;
};
const open = async (tx: Tx, pipeline: 'lidlar' | 'baza') => {
  const [r] = await tx.q<{ r: { id: string } }>(
    `select public.${pipeline === 'baza' ? 'create_baza_lead' : 'create_lead'}($1) as r`,
    [{ full_name: 'Birinchi Sinov', phone: PHONE }],
  );
  return r!.r.id;
};
const first = async (tx: Tx, order: string) =>
  (await tx.q<{ v: boolean | null }>('select public.first_baza_order($1) as v', [order]))[0]!.v;
/** The order as the owner of the database would leave it. */
const set = async (tx: Tx, order: string, change: string) => {
  await tx.exec('reset role');
  await tx.q(`update public.orders set ${change} where id = $1`, [order]);
  await tx.exec('set local role authenticated');
};

describe('first_baza_order', () => {
  it('is true for a client put into the Baza by hand who has not bought before', async () => {
    await asUser(db, U.operator, async (tx) => {
      const order = await place(tx, await open(tx, 'baza'));
      await as(tx, U.rop);
      expect(await first(tx, order)).toBe(true);
      await as(tx, U.admin);
      expect(await first(tx, order)).toBe(true);
    });
  });

  it('is not said about a lead: a first order is the usual thing there', async () => {
    await asUser(db, U.operator, async (tx) => {
      const order = await place(tx, await open(tx, 'lidlar'));
      await as(tx, U.rop);
      expect(await first(tx, order)).toBe(false);
    });
  });

  it('counts only an earlier order that was agreed to and not given back', async () => {
    await asUser(db, U.operator, async (tx) => {
      const earlier = await place(tx, await open(tx, 'lidlar'));
      const order = await place(tx, await open(tx, 'baza'));
      expect(await first(tx, order), 'waiting for the ROP').toBe(true);
      await set(tx, earlier, `approval = 'ok'`);
      expect(await first(tx, order), 'agreed').toBe(false);
      await set(tx, earlier, `delivery_state = 'delivered', delivered_at = now()`);
      expect(await first(tx, order), 'delivered').toBe(false);
      await set(tx, earlier, `delivery_state = 'returned', delivered_at = null, returned_at = now()`);
      expect(await first(tx, order), 'returned').toBe(true);
      await set(tx, earlier, `delivery_state = 'canceled'`);
      expect(await first(tx, order), 'canceled by the logistics').toBe(true);
      await set(tx, earlier, `delivery_state = null, status = 'canceled', canceled_at = now()`);
      expect(await first(tx, order), 'canceled').toBe(true);
    });
  });

  it('sees the earlier order of another room, which this ROP cannot open', async () => {
    await asUser(db, U.operator, async (tx) => {
      const lead = await open(tx, 'lidlar');
      await set(tx, await place(tx, lead), `approval = 'ok'`);
      const order = await place(tx, await open(tx, 'baza'));
      await tx.exec('reset role');
      await tx.q('update public.leads set room_id = $2, owner_id = null where id = $1', [lead, ROOM2]);
      await tx.exec('set local role authenticated');
      await as(tx, U.rop);
      expect(await tx.q('select 1 from public.leads where id = $1', [lead])).toHaveLength(0);
      expect(await first(tx, order)).toBe(false);
    });
  });

  it('says nothing about an order the caller cannot see', async () => {
    await asUser(db, U.operator, async (tx) => {
      const order = await place(tx, await open(tx, 'baza'));
      for (const uid of [ROP2, LOGIST]) {
        await as(tx, uid);
        expect(await first(tx, order), uid).toBeNull();
      }
      await tx.exec('set local role anon');
      await expect(first(tx, order)).rejects.toThrow(/permission denied/);
    });
  });
});
