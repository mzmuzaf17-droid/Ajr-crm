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
        ($1, 't-logist', 'Logist', 'logistics'), ($2, 't-kuryer1', 'Kuryer 1', 'courier'),
        ($3, 't-kuryer2', 'Kuryer 2', 'courier'), ($4, 't-buxgalter', 'Buxgalter', 'accountant')`,
      [LOGISTICS, COURIER, COURIER2, ACCOUNTANT],
    );
    // The demo moves older orders along the path; here every order starts as "Yangi".
    await tx.q(`update public.orders set status = 'confirmed', courier_id = null`);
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

describe('MVP base: order roles never read sales tables directly (RLS)', () => {
  for (const [role, uid] of [
    ['logistics', LOGISTICS],
    ['courier', COURIER],
    ['accountant', ACCOUNTANT],
  ] as const) {
    it(`${role}: no rows in orders, customers, leads, tasks`, async () => {
      await withOrders(async (tx) => {
        await become(tx, uid);
        for (const t of ['orders', 'order_items', 'customers', 'leads', 'tasks', 'lead_events']) {
          expect(await tx.q(`select 1 from public.${t} limit 1`), t).toEqual([]);
        }
      });
    });
  }

  it('cannot change orders directly', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, LOGISTICS);
      await expect(tx.q(`update public.orders set status = 'success' where id = $1`, [ids[1]])).rejects.toThrow(
        /permission denied/,
      );
    });
  });
});

describe('MVP step 3: order list for each role', () => {
  type Row = { id: string; full_name: string | null; phone: string | null; address: string | null; total: number };
  const list = (tx: Tx) => tx.q<Row>('select * from public.order_list()');

  it('logistics and courier get name, phone and address of the orders they see', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, LOGISTICS);
      const l = await list(tx);
      expect(l.map((r) => r.id).sort()).toEqual([ids[1]!, ids[2]!, ids[3]!].sort());
      expect(l.every((r) => r.phone?.startsWith('+998') && r.full_name)).toBe(true);
      await become(tx, COURIER);
      expect((await list(tx)).map((r) => r.id)).toEqual([ids[2]!]);
    });
  });

  it('accountant gets amounts but no customer data', async () => {
    await withOrders(async (tx, ids) => {
      await become(tx, ACCOUNTANT);
      const l = await list(tx);
      expect(l.map((r) => r.id)).toEqual([ids[3]!]);
      expect(l[0]).toMatchObject({ full_name: null, phone: null, address: null });
      expect(l[0]!.total).toBeGreaterThan(0);
    });
  });

  it('operator sees only orders of their own leads', async () => {
    await withOrders(async (tx) => {
      await become(tx, DEMO_USERS.operator);
      const mine = (await list(tx)).length;
      await tx.q('reset role');
      const all = (await tx.q<{ n: number }>('select count(*)::int as n from public.orders o join public.leads l on l.id = o.lead_id where l.owner_id = $1', [DEMO_USERS.operator]))[0]!.n;
      expect(mine).toBe(all);
    });
  });
});
