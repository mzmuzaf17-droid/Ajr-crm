// MVP plan step 2 (docs/loyiha.md 17): stages and loss reasons as tables, 3 new roles, order columns, RLS.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const LOGISTICS = '00000000-0000-4000-8000-0000000000a1';
const COURIER = '00000000-0000-4000-8000-0000000000a2';
const COURIER2 = '00000000-0000-4000-8000-0000000000a3';
const ACCOUNTANT = '00000000-0000-4000-8000-0000000000a4';

const become = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);

/** As owner: 3 new-role users and 4 orders in different states; then the callback runs as `authenticated`. */
async function withOrders(fn: (tx: Tx, orders: string[]) => Promise<void>) {
  await asOwner(db, async (tx) => {
    await tx.q(
      `insert into public.users (id, login, full_name, role) values
        ($1, 'logist', 'Logist', 'logistics'), ($2, 'kuryer1', 'Kuryer 1', 'courier'),
        ($3, 'kuryer2', 'Kuryer 2', 'courier'), ($4, 'buxgalter', 'Buxgalter', 'accountant')`,
      [LOGISTICS, COURIER, COURIER2, ACCOUNTANT],
    );
    const ids = (await tx.q<{ id: string }>('select id from public.orders order by confirmed_at, id limit 4')).map((r) => r.id);
    expect(ids).toHaveLength(4);
    // [0] new (operator just created) · [1] approved · [2] handed to courier 1 · [3] success via courier 2
    await tx.q(`update public.orders set status = 'approved' where id = $1`, [ids[1]]);
    await tx.q(`update public.orders set status = 'handed', courier_id = $2 where id = $1`, [ids[2], COURIER]);
    await tx.q(`update public.orders set status = 'success', courier_id = $2 where id = $1`, [ids[3], COURIER2]);
    await tx.q('set local role authenticated');
    await fn(tx, ids);
  });
}

const orderIds = async (tx: Tx) => (await tx.q<{ id: string }>('select id from public.orders')).map((r) => r.id).sort();
const customerCount = async (tx: Tx) => (await tx.q<{ n: number }>('select count(*)::int as n from public.customers'))[0]!.n;
const leadCount = async (tx: Tx) => (await tx.q<{ n: number }>('select count(*)::int as n from public.leads'))[0]!.n;

describe('MVP base: reference data', () => {
  it('has the 8 agreed funnel stages in order, each tied to a lead stage', async () => {
    const rows = await asUser(db, DEMO_USERS.operator, (tx) =>
      tx.q<{ code: string; name: string; kind: string }>(
        'select code, name, kind from public.funnel_stages where is_active order by sort',
      ),
    );
    expect(rows).toEqual([
      { code: 'new', name: 'Yangi', kind: 'open' },
      { code: 'callback', name: 'Qayta aloqa', kind: 'open' },
      { code: 'no_answer', name: 'Aloqa o‘rnatilmadi', kind: 'open' },
      { code: 'consulting', name: 'Qaror qabul qilmoqda', kind: 'open' },
      { code: 'almost', name: 'Keyinroq oladi', kind: 'open' },
      { code: 'confirmed', name: 'Buyurtma', kind: 'open' },
      { code: 'success', name: 'Muvaffaqiyatli', kind: 'won' },
      { code: 'refused', name: 'Rad etildi', kind: 'lost' },
    ]);
  });

  it('has the 6 agreed loss reasons', async () => {
    const rows = await asUser(db, DEMO_USERS.operator, (tx) =>
      tx.q<{ name: string }>('select name from public.loss_reasons where is_active order by sort'),
    );
    expect(rows.map((r) => r.name)).toEqual(['Qimmat', 'Ishonmadi', 'Boshqa joydan oldi', 'Kerak emas', 'Javob bermadi', 'Boshqa']);
  });

  it('has the 5 agreed products and one test room', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const products = await tx.q<{ name: string }>('select name from public.products where is_active order by sort');
      expect(products.map((r) => r.name)).toEqual([
        'Ajr Qora Sedana',
        'Ajr for Men',
        'Ajr for Women',
        'Ajr for Kids',
        'Ajr Omega 3-6-9',
      ]);
      expect(await tx.q('select name from public.rooms')).toEqual([{ name: '1-xona' }]);
    });
  });

  it('every old closing reason except wrong number / duplicate maps to a loss reason', async () => {
    const rows = await asUser(db, DEMO_USERS.admin, (tx) =>
      tx.q<{ code: string }>('select code::text from public.loss_reasons where code is not null order by code'),
    );
    expect(rows.map((r) => r.code)).toEqual(['bought_elsewhere', 'distrust', 'expensive', 'not_needed', 'other']);
  });

  it('nobody writes reference tables directly (admin screens use functions later)', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(tx.q(`update public.funnel_stages set name = 'X'`)).rejects.toThrow(/permission denied/);
    });
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(tx.q(`insert into public.loss_reasons (name) values ('X')`)).rejects.toThrow(/permission denied/);
    });
  });
});

describe('MVP base: who sees which orders (RLS)', () => {
  it('logistics: approved and later orders of every room, their customers, no leads', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, LOGISTICS);
      expect(await orderIds(tx)).toEqual([ids[1]!, ids[2]!, ids[3]!].sort());
      expect(await customerCount(tx)).toBe(3);
      expect(await leadCount(tx)).toBe(0);
      const items = await tx.q<{ order_id: string }>('select distinct order_id from public.order_items');
      expect(items.every((r) => ids.slice(1).includes(r.order_id))).toBe(true);
    });
  });

  it('courier: only orders given to them, with that customer’s phone and address', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, COURIER);
      expect(await orderIds(tx)).toEqual([ids[2]!]);
      const c = await tx.q<{ phone_e164: string }>('select phone_e164, address from public.customers');
      expect(c).toHaveLength(1);
      expect(c[0]!.phone_e164).toMatch(/^\+998\d{9}$/);
      expect(await leadCount(tx)).toBe(0);
    });
  });

  it('accountant: only successful orders, no customers or leads', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, ACCOUNTANT);
      expect(await orderIds(tx)).toEqual([ids[3]!]);
      expect(await customerCount(tx)).toBe(0);
      expect(await leadCount(tx)).toBe(0);
    });
  });

  it('new roles cannot change orders directly', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, LOGISTICS);
      await expect(tx.q(`update public.orders set status = 'success' where id = $1`, [ids[1]])).rejects.toThrow(
        /permission denied/,
      );
    });
  });

  it('operator still sees their own orders as before', async () => {
    await withOrders(async (tx) => {
      await become(tx, DEMO_USERS.operator);
      expect((await orderIds(tx)).length).toBeGreaterThan(0);
      await become(tx, COURIER);
      expect(await tx.q('select id from public.tasks')).toEqual([]);
    });
  });
});
