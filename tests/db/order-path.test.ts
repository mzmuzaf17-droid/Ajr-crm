// B1.4 "Zakaz yo'li" (docs/loyiha.md 17): operator → ROP → logistics → Uspeshka / Atkaz.
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

const ROOM2 = '00000000-0000-4000-8000-0000000000e2';
const ROP2 = '00000000-0000-4000-8000-0000000000e3';
let db: Driver;
let products: string[] = [];
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.q(`insert into public.rooms (id, name) values ($1, '2-xona')`, [ROOM2]);
    await tx.q(`insert into public.users (id, login, full_name, role, room_id) values ($1, 'rop2', 'Ikkinchi ROP', 'rop', $2)`, [
      ROP2,
      ROOM2,
    ]);
    products = (await tx.q<{ id: string }>('select id from public.products order by sort')).map((p) => p.id);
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
/** Reads past the row rules, as the owner of the database. */
async function raw<T extends object>(tx: Tx, sql: string, params: unknown[] = []) {
  await tx.exec('reset role');
  const rows = await tx.q<T>(sql, params);
  await tx.exec('set local role authenticated');
  return rows;
}

const four = () => [{ product_id: products[0], qty: 4, price: 800_000 }];
const order = (extra: object = {}) => ({
  items: four(),
  address: 'Toshkent, Chilonzor 5',
  delivery_date: tomorrow(),
  ...extra,
});
const tomorrow = () => new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10);

/** An open lead of the demo operator turned into an order by `who`. */
async function place(tx: Tx, who: string = U.operator) {
  await as(tx, U.operator);
  const [l] = await tx.q<{ id: string }>(
    `select id from public.v_leads where stage = 'almost' and owner_id = $1 order by created_at limit 1`,
    [U.operator],
  );
  await as(tx, who);
  await tx.q(`select public.change_stage($1, 'confirmed', $2)`, [l!.id, { order: order() }]);
  const [o] = await tx.q<{ order_id: string }>('select order_id from public.v_leads where id = $1', [l!.id]);
  return { lead: l!.id, id: o!.order_id };
}
const review = async (tx: Tx, id: string, ok: boolean, p: object = {}) =>
  (await tx.q<{ r: object }>('select public.review_order($1, $2, $3) as r', [id, ok, p]))[0]!.r;
const update = async (tx: Tx, id: string, p: object) =>
  (await tx.q<{ r: object }>('select public.update_order($1, $2) as r', [id, p]))[0]!.r;
const move = async (tx: Tx, id: string, state: string, p: object = {}) =>
  (await tx.q<{ r: object }>('select public.set_order_delivery($1, $2, $3) as r', [id, state, p]))[0]!.r;
const send = async (tx: Tx, id: string, version: number) => {
  const [k] = await tx.q<{ id: string }>('select id from public.couriers where is_active order by full_name limit 1');
  return move(tx, id, 'with_courier', { expected_version: version, courier_id: k!.id, delivery_date: tomorrow() });
};
const tasks = (tx: Tx, lead: string) =>
  raw<{ title: string; assignee_id: string }>(
    tx,
    `select title, assignee_id from public.tasks where lead_id = $1 and done_at is null and canceled_at is null order by due_at, title`,
    [lead],
  );
const sold = async (tx: Tx) => {
  await as(tx, U.operator);
  const [r] = await tx.q<{ plan: number; placed: number; confirmed: number; pay: number; rating: number }>(
    `select (public.plan_status() ->> 'sold')::float8 as plan, (h ->> 'placed_sum')::float8 as placed,
       (h ->> 'confirmed_sum')::float8 as confirmed, (h -> 'pay' ->> 'total')::float8 as pay,
       (select total::float8 from public.rating('month') where is_me) as rating
     from public.home_summary() h`,
  );
  return r!;
};

describe('the ROP confirms', () => {
  it('an order waits for the ROP and counts toward pay, plan and rating only after that, on the day it was placed', async () => {
    await asUser(db, U.operator, async (tx) => {
      const before = await sold(tx);
      const { id, lead } = await place(tx);
      const waiting = await sold(tx);
      expect(waiting.placed - before.placed).toBe(800_000);
      expect(waiting).toMatchObject({ plan: before.plan, confirmed: before.confirmed, pay: before.pay, rating: before.rating });
      await as(tx, U.rop);
      const [row] = await tx.q<{ step: string }>('select step from public.v_order_desk where order_id = $1', [id]);
      expect(row!.step).toBe('waiting');
      expect(await review(tx, id, true, { expected_version: 0 })).toEqual({ approval: 'ok', version: 1 });
      const after = await sold(tx);
      expect(after.plan - before.plan).toBe(800_000);
      expect(after.confirmed - before.confirmed).toBe(800_000);
      expect(after.rating - before.rating).toBe(800_000);
      expect(after.pay).toBeGreaterThan(before.pay);
      const [o] = await raw<{ same: boolean; approved_by: string }>(
        tx,
        `select confirmed_at = now() as same, approved_by from public.orders where id = $1`,
        [id],
      );
      expect(o).toEqual({ same: true, approved_by: U.rop });
      const ev = await raw<{ d: string; actor_id: string }>(
        tx,
        `select data ->> 'delivery' as d, actor_id from public.lead_events where lead_id = $1 and kind = 'delivery'`,
        [lead],
      );
      expect(ev).toEqual([{ d: 'approved', actor_id: U.rop }]);
    });
  });

  it('only the ROP of the room or the admin; an old window and a second press are refused', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await place(tx);
      await fails(tx, () => review(tx, id, true, { expected_version: 0 }), /FORBIDDEN/);
      await as(tx, U.operator2);
      await fails(tx, () => review(tx, id, true, { expected_version: 0 }), /NOT_FOUND/);
      await as(tx, ROP2);
      await fails(tx, () => review(tx, id, true, { expected_version: 0 }), /NOT_FOUND/);
      await as(tx, U.logistics);
      await fails(tx, () => review(tx, id, true, { expected_version: 0 }), /FORBIDDEN/);
      await as(tx, U.admin);
      await fails(tx, () => review(tx, id, true, { expected_version: 7 }), /STALE_DELIVERY/);
      await review(tx, id, true, { expected_version: 0 });
      await fails(tx, () => review(tx, id, true, { expected_version: 1 }), /REVIEW_DONE/);
    });
  });

  it('gives it back with what to correct; the operator corrects it and it waits again', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await fails(tx, () => review(tx, id, false, { expected_version: 0 }), /REASON_REQUIRED/);
      await fails(tx, () => review(tx, id, false, { expected_version: 0, reason: 'x' }), /REASON_REQUIRED/);
      await fails(
        tx,
        () => review(tx, id, false, { expected_version: 0, reason: 'total', note: 'a'.repeat(301) }),
        /NOTE_LONG/,
      );
      await review(tx, id, false, { expected_version: 0, reason: 'address', note: 'Uy raqami yo‘q' });
      expect(await tasks(tx, lead)).toEqual([{ title: 'ROP zakazni qaytardi: manzil', assignee_id: U.operator }]);
      await as(tx, U.operator);
      await fails(tx, () => update(tx, id, order({ expected_version: 0 })), /STALE_DELIVERY/);
      await fails(tx, () => update(tx, id, order({ expected_version: 1, items: [] })), /TOTAL_REQUIRED|ITEMS_REQUIRED/);
      await as(tx, U.operator2);
      await fails(tx, () => update(tx, id, order({ expected_version: 1 })), /NOT_FOUND/);
      await as(tx, U.operator);
      expect(await update(tx, id, order({ expected_version: 1, address: 'Toshkent, Chilonzor 5, 12-uy' }))).toEqual({
        approval: 'waiting',
        version: 2,
      });
      expect(await tasks(tx, lead)).toEqual([]);
      const [o] = await tx.q('select approval, approval_reason, address, total::int from public.orders where id = $1', [id]);
      expect(o).toEqual({
        approval: 'waiting',
        approval_reason: null,
        address: 'Toshkent, Chilonzor 5, 12-uy',
        total: 800_000,
      });
      // After the confirmation the operator cannot change it; the ROP can take it back while it is here.
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 2 });
      await as(tx, U.operator);
      await fails(tx, () => update(tx, id, order({ expected_version: 3 })), /ORDER_LOCKED/);
      await as(tx, U.rop);
      await review(tx, id, false, { expected_version: 3, reason: 'phone' });
    });
  });

  it('an order written by the ROP or the admin is confirmed at once', async () => {
    for (const who of [U.rop, U.admin])
      await asUser(db, who, async (tx) => {
        const { id } = await place(tx, who);
        const [o] = await tx.q('select approval, approved_by from public.orders where id = $1', [id]);
        expect(o).toEqual({ approval: 'ok', approved_by: who });
      });
  });
});

describe('the logistics', () => {
  it('gives to a courier only after the ROP; the operator and the ROP cannot mark the result', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await place(tx);
      await as(tx, U.logistics);
      await fails(tx, () => send(tx, id, 0), /NOT_FOUND/);
      await as(tx, U.admin);
      await fails(tx, () => send(tx, id, 0), /NOT_APPROVED/);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      for (const who of [U.operator, U.rop]) {
        await as(tx, who);
        await fails(tx, () => send(tx, id, 1), /FORBIDDEN/);
      }
      await as(tx, U.logistics);
      expect(await send(tx, id, 1)).toEqual({ state: 'with_courier', version: 2 });
      for (const who of [U.operator, U.rop]) {
        await as(tx, who);
        await fails(tx, () => move(tx, id, 'delivered', { expected_version: 2 }), /FORBIDDEN/);
      }
      // On its way: it can be neither taken back, nor canceled, nor corrected.
      await as(tx, U.rop);
      await fails(tx, () => review(tx, id, false, { expected_version: 2, reason: 'total' }), /REVIEW_DONE/);
      await fails(tx, () => move(tx, id, 'canceled', { expected_version: 2 }), /DELIVERY_TRANSITION/);
      await as(tx, U.operator);
      await fails(tx, () => update(tx, id, order({ expected_version: 2 })), /ORDER_LOCKED/);
      await as(tx, U.admin);
      const [l] = await tx.q<{ id: string }>('select lead_id as id from public.orders where id = $1', [id]);
      await fails(
        tx,
        () => tx.q(`select public.change_stage($1, 'refused', '{"reason":"expensive"}')`, [l!.id]),
        /ORDER_ON_WAY/,
      );
    });
  });

  it('a part of the order is Uspeshka: pieces and money taken; reports count what was taken, pay stays on the order', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      const before = await sold(tx);
      await as(tx, U.logistics);
      await send(tx, id, 1);
      const two = [{ product_id: products[0], qty: 2 }];
      const go = (p: object) => () => move(tx, id, 'delivered', { expected_version: 2, ...p });
      await fails(tx, go({ items: two }), /TAKEN_TOTAL/);
      await fails(tx, go({ items: two, taken_total: 900_000 }), /TAKEN_TOTAL/);
      await fails(tx, go({ items: [{ product_id: products[0], qty: 5 }], taken_total: 1 }), /TAKEN_QTY/);
      await fails(tx, go({ items: [{ product_id: products[1], qty: 1 }], taken_total: 1 }), /TAKEN_QTY/);
      await fails(tx, go({ items: [{ product_id: products[0], qty: 0 }], taken_total: 1 }), /TAKEN_NONE/);
      await go({ items: two, taken_total: 400_000 })();
      const [o] = await raw<{ total: number; taken: number; days: number; pieces: number }>(
        tx,
        `select total::int, taken_total::int as taken, course_end - (now() at time zone 'Asia/Tashkent')::date as days,
           2 * (select course_days from public.products where id = $2) as pieces from public.orders where id = $1`,
        [id, products[0]],
      );
      expect(o).toMatchObject({ total: 800_000, taken: 400_000 });
      expect(o!.days).toBe(o!.pieces);
      // The calls after the delivery go to the operator.
      const list = await tasks(tx, lead);
      expect(list).toHaveLength(2);
      expect(list.every((t) => t.assignee_id === U.operator)).toBe(true);
      expect((await sold(tx)).plan).toBe(before.plan);
      const [r] = await tx.q<{ received: number }>(
        'select received::int from public.v_order_outcomes where order_id = $1 and delivered',
        [id],
      );
      expect(r!.received).toBe(400_000);
    });
  });

  it('Uspeshka pressed by mistake: only the admin takes it back, with a reason; its calls are called off', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      await as(tx, U.logistics);
      await send(tx, id, 1);
      await move(tx, id, 'delivered', { expected_version: 2 });
      await fails(tx, () => move(tx, id, 'undo', { expected_version: 3, note: 'Xato' }), /FORBIDDEN/);
      await as(tx, U.admin);
      await fails(tx, () => move(tx, id, 'undo', { expected_version: 3 }), /NOTE_REQUIRED/);
      expect(await move(tx, id, 'undo', { expected_version: 3, note: 'Xato bosildi' })).toEqual({
        state: 'with_courier',
        version: 4,
      });
      expect(await tasks(tx, lead)).toEqual([]);
      const [o] = await tx.q('select delivery_state, delivered_at, taken_total, course_end from public.orders where id = $1', [id]);
      expect(o).toEqual({ delivery_state: 'with_courier', delivered_at: null, taken_total: null, course_end: null });
    });
  });

  it('after an Atkaz the same order goes again without the ROP, a changed one waits for the ROP', async () => {
    for (const changed of [false, true])
      await asUser(db, U.operator, async (tx) => {
        const { id, lead } = await place(tx);
        await as(tx, U.rop);
        await review(tx, id, true, { expected_version: 0 });
        await as(tx, U.logistics);
        await send(tx, id, 1);
        await move(tx, id, 'returned', { expected_version: 2, reason: 'not_home' });
        expect(await tasks(tx, lead)).toEqual([
          { title: 'Qayta aloqa: buyurtma qaytdi (Uyda yo‘q)', assignee_id: U.operator },
        ]);
        await as(tx, U.operator);
        const r = await update(
          tx,
          id,
          order({ expected_version: 3, note: 'Kechqurun', ...(changed ? { address: 'Toshkent, Sergeli' } : {}) }),
        );
        expect(r).toEqual({ approval: changed ? 'waiting' : 'ok', version: 4 });
        expect(await tasks(tx, lead)).toEqual([]);
        const [d] = await tx.q('select step from public.v_order_desk where order_id = $1', [id]);
        expect(d).toEqual({ step: changed ? 'waiting' : 'give' });
      });
  });

  it('the logistics itself sends an Atkaz again', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      await as(tx, U.logistics);
      await send(tx, id, 1);
      await move(tx, id, 'returned', { expected_version: 2, reason: 'phone_off' });
      expect(await send(tx, id, 3)).toEqual({ state: 'with_courier', version: 4 });
    });
  });
});

/** The buyout report of the admin over everything, the "Jami" row and the couriers. */
const buyout = async (tx: Tx) => {
  await as(tx, U.admin);
  const [r] = await tx.q<{ r: { totals: Record<string, number>; by_courier: Record<string, number>[] } }>(
    `select public.buyout_report('2020-01-01', '2100-01-01') as r`,
  );
  const sum = (key: string) => r!.r.by_courier.reduce((n, k) => n + k[key]!, 0);
  return { ...r!.r.totals, courier_handed: sum('handed'), courier_returned: sum('returned') };
};
const diff = (a: Record<string, unknown>, b: Record<string, unknown>) =>
  Object.fromEntries(Object.keys(a).filter((k) => a[k] !== b[k]).map((k) => [k, Number(b[k]) - Number(a[k])]));

describe('a parcel that came back stays in the reports when the operator sends the order again', () => {
  /** An order the courier brought back; then corrected (`address`) or sent again as it was. */
  async function cameBack(tx: Tx, address?: string) {
    const o = await place(tx);
    await as(tx, U.rop);
    await review(tx, o.id, true, { expected_version: 0 });
    const before = await buyout(tx);
    await as(tx, U.logistics);
    await send(tx, o.id, 1);
    await move(tx, o.id, 'returned', { expected_version: 2, reason: 'refused' });
    const atkaz = await buyout(tx);
    expect(diff(before, atkaz)).toEqual({ handed: 1, returned: 1, not_sent: -1, courier_handed: 1, courier_returned: 1 });
    await as(tx, U.operator);
    await update(tx, o.id, order({ expected_version: 3, ...(address ? { address } : {}) }));
    return { ...o, before, atkaz };
  }

  it('sent again: still "Qaytdi" until a courier takes it, then on the way, then Uspeshka', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, atkaz } = await cameBack(tx);
      expect(diff(atkaz, await buyout(tx))).toEqual({});
      await as(tx, U.logistics);
      await send(tx, id, 4);
      expect(diff(atkaz, await buyout(tx))).toEqual({ returned: -1, in_transit: 1, courier_returned: -1 });
      await as(tx, U.logistics);
      await move(tx, id, 'delivered', { expected_version: 5 });
      expect(diff(atkaz, await buyout(tx))).toMatchObject({ returned: -1, delivered: 1 });
    });
  });

  it('sent again and then cancelled by the ROP: it was a return', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, atkaz } = await cameBack(tx);
      await as(tx, U.rop);
      await move(tx, id, 'canceled', { expected_version: 4 });
      expect(diff(atkaz, await buyout(tx))).toEqual({});
    });
  });

  it('corrected: the trip still counts while the ROP looks at it and after a cancel, its sum does not', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, atkaz } = await cameBack(tx, 'Toshkent, Sergeli');
      expect(diff(atkaz, await buyout(tx))).toEqual({ confirmed_sum: -800_000 });
      await as(tx, U.rop);
      await move(tx, id, 'canceled', { expected_version: 4 });
      expect(diff(atkaz, await buyout(tx))).toEqual({ confirmed_sum: -800_000 });
    });
  });

  it('counts for the advice to take the money first (B4.3)', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { lead } = await cameBack(tx);
      await raw(
        tx,
        `with l as (insert into public.leads (customer_id, source_id, room_id, owner_id, stage)
           select customer_id, source_id, room_id, owner_id, 'confirmed' from public.leads, generate_series(1, 2) where id = $1 returning id)
         insert into public.orders (lead_id, total, delivery_state, handed_at, approval)
           select id, 400000, 'returned', now(), 'ok' from l`,
        [lead],
      );
      const [r] = await tx.q<{ n: number | null }>('select public.prepay_advice($1) as n', [lead]);
      expect(r!.n).toBe(3);
    });
  });
});

it('orders sent again before this release get their Atkaz back from the history', async () => {
  const sql = await readFile('supabase/migrations/20261230000000_b1_came_back.sql', 'utf8');
  const fill = /update public\.orders o set came_back_at[\s\S]*?;/.exec(sql)![0];
  await asUser(db, U.operator, async (tx) => {
    const { id } = await place(tx);
    await as(tx, U.rop);
    await review(tx, id, true, { expected_version: 0 });
    await as(tx, U.logistics);
    await send(tx, id, 1);
    await move(tx, id, 'returned', { expected_version: 2, reason: 'refused' });
    await as(tx, U.operator);
    await update(tx, id, order({ expected_version: 3 }));
    const kept = `select id, came_back_at, came_back_courier_id from public.orders where came_back_at is not null`;
    const want = await raw(tx, kept);
    expect(want).toMatchObject([{ id, came_back_courier_id: expect.any(String) }]);
    await tx.exec('reset role');
    await tx.q('update public.orders set came_back_at = null, came_back_courier_id = null');
    await tx.q(fill);
    expect(await raw(tx, kept)).toEqual(want);
  });
});

describe('a cancelled order', () => {
  it('leaves no "ROP zakazni qaytardi" task: there is nothing to correct any more', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, false, { expected_version: 0, reason: 'address' });
      expect(await tasks(tx, lead)).toHaveLength(1);
      await move(tx, id, 'canceled', { expected_version: 1 });
      expect(await tasks(tx, lead)).toEqual([]);
    });
  });
  it('the call after an Atkaz stays: the customer is still to be called', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      await as(tx, U.logistics);
      await send(tx, id, 1);
      await move(tx, id, 'returned', { expected_version: 2, reason: 'not_home' });
      await as(tx, U.rop);
      await move(tx, id, 'canceled', { expected_version: 3 });
      expect(await tasks(tx, lead)).toHaveLength(1);
    });
  });
});

type Page = { counts: Record<string, number>; total: number; rows: Record<string, unknown>[] };
const page = async (tx: Tx, step: string, q: string | null = null) =>
  (await tx.q<{ r: Page }>('select public.logistics_orders($1, $2) as r', [step, q]))[0]!.r;

describe('what the logistics sees', () => {
  it('confirmed orders of every room: only the order, name, phone and address', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.logistics);
      const has = (p: Page) => p.rows.some((r) => r.order_id === id);
      const [c] = await raw<{ name: string; phone: string }>(
        tx,
        'select full_name as name, phone_e164 as phone from public.v_leads where id = $1',
        [lead],
      );
      expect(has(await page(tx, 'give', c!.phone))).toBe(false);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      await as(tx, U.logistics);
      const p = await page(tx, 'give', c!.phone);
      const row = p.rows.find((r) => r.order_id === id)!;
      expect(row).toMatchObject({ full_name: c!.name, phone: c!.phone, address: 'Toshkent, Chilonzor 5', total: 800_000 });
      expect(Object.keys(row).sort()).toEqual(
        [
          'order_id', 'version', 'full_name', 'phone', 'address', 'note', 'items', 'total', 'taken_total', 'delivery_date',
          'state', 'courier_id', 'courier_name', 'return_reason', 'finished_at',
        ].sort(),
      );
      // The search never matches "everything" by a wildcard.
      expect((await page(tx, 'give', '%')).total).toBe(0);
      await tx.q('select public.log_order_phone_copy($1)', [id]);
      const ev = await raw(tx, `select 1 from public.lead_events where lead_id = $1 and kind = 'phone_viewed' and actor_id = $2`, [
        lead,
        U.logistics,
      ]);
      expect(ev).toHaveLength(1);
      await fails(tx, () => page(tx, 'all'), /BAD_STEP/);
    });
  });

  it('results only of the last 30 days', async () => {
    await asUser(db, U.logistics, async (tx) => {
      const p = await page(tx, 'done');
      const [n] = await raw<{ n: number }>(
        tx,
        `select count(*)::int as n from public.orders where status = 'confirmed' and delivery_state in ('delivered', 'returned')
           and coalesce(delivered_at, returned_at) >= now() - interval '30 days'`,
      );
      expect(p.total).toBe(n!.n);
      const [old] = await raw<{ id: string }>(
        tx,
        `update public.orders set delivered_at = now() - interval '31 days'
         where id = (select id from public.orders where delivery_state = 'delivered' limit 1) returning id`,
      );
      await fails(tx, () => tx.q('select public.log_order_phone_copy($1)', [old!.id]), /NOT_FOUND/);
      const day = await tx.q('select * from public.logistics_courier_day((now() at time zone $1)::date)', ['Asia/Tashkent']);
      expect(day).toHaveLength(7);
      expect(await tx.q('select * from public.logistics_courier_day((now() at time zone $1)::date - 31)', ['Asia/Tashkent'])).toEqual([]);
    });
  });

  const OWN = ['calls', 'tasks', 'v_tasks', 'plans', 'note_mentions'];
  it('not even the call-back task its own Atkaz creates', async () => {
    await asUser(db, U.operator, async (tx) => {
      const { id, lead } = await place(tx);
      await as(tx, U.rop);
      await review(tx, id, true, { expected_version: 0 });
      await as(tx, U.logistics);
      const version = async () =>
        (await raw<{ v: number }>(tx, 'select delivery_version as v from public.orders where id = $1', [id]))[0]!.v;
      await send(tx, id, await version());
      await move(tx, id, 'returned', { expected_version: await version(), reason: 'not_home' });
      expect((await tasks(tx, lead)).length).toBeGreaterThan(0);
      for (const t of OWN) expect(await tx.q(`select 1 from public.${t} limit 1`), t).toEqual([]);
    });
  });

  it('an operator made logistics keeps nothing of the old work', async () => {
    await asUser(db, U.operator, async (tx) => {
      expect(await tx.q('select 1 from public.tasks limit 1')).toHaveLength(1);
      await raw(tx, `update public.users set role = 'logistics', room_id = null where id = $1`, [U.operator]);
      for (const t of OWN) expect(await tx.q(`select 1 from public.${t} limit 1`), t).toEqual([]);
    });
  });

  it('of the settings only how to dial; no sources, scripts or product rules', async () => {
    await asUser(db, U.logistics, async (tx) => {
      expect(await tx.q(`select 1 from public.settings where key <> 'telephony'`)).toEqual([]);
      for (const t of ['sources', 'sales_scripts', 'product_objections', 'product_cautions', 'claim_rules'])
        expect(await tx.q(`select 1 from public.${t} limit 1`), t).toEqual([]);
    });
  });

  it('nothing else: no leads, clients, tasks, talk, staff, ratings or the functions of others', async () => {
    await asUser(db, U.logistics, async (tx) => {
      for (const t of [
        'leads', 'customers', 'customer_contacts', 'customer_profile', 'orders', 'order_items', 'lead_events', 'tasks',
        'calls', 'note_mentions', 'plans', 'rooms', 'ad_spend', 'export_log', 'v_leads', 'v_order_desk', 'v_courier_day',
        'v_order_outcomes', 'v_orders', 'v_customer_value',
      ])
        expect(await tx.q(`select 1 from public.${t} limit 1`), t).toEqual([]);
      const [lead] = await raw<{ id: string; customer_id: string }>(tx, 'select id, customer_id from public.leads limit 1');
      const l = lead!.id;
      for (const call of [
        'home_summary()', `rating('month')`, `rooms_rating('month')`, 'staff_list()', 'my_chat()',
        `log_phone_copy('${l}')`, `get_full_phone('${l}')`, `add_note('${l}', 'x')`, `lead_owners('${l}')`,
        `log_export('{}', 1)`, `change_stage('${l}', 'no_answer')`, `update_lead('${l}', '{}')`,
        `ad_report(current_date, current_date)`, `create_lead('{}')`,
      ])
        await fails(tx, () => tx.q(`select public.${call}`), /FORBIDDEN/);
      expect((await tx.q<{ n: number | null }>('select public.prepay_advice($1) as n', [l]))[0]!.n).toBeNull();
      expect((await tx.q<{ ok: boolean }>('select public.can_see_lead($1) as ok', [l]))[0]!.ok).toBe(false);
      // Mentioned in a note by a crafted request: the card still stays closed.
      await raw(
        tx,
        `insert into public.note_mentions (event_id, user_id, lead_id)
         select id, $1, lead_id from public.lead_events where lead_id = $2 limit 1`,
        [U.logistics, l],
      );
      expect((await tx.q<{ ok: boolean }>('select public.invited_to_lead($1) as ok', [l]))[0]!.ok).toBe(false);
      await tx.q(`select set_config('app.open_lead', $1, true)`, [l]);
      expect(await tx.q('select 1 from public.leads')).toEqual([]);
    });
  });

  it('the operator and the ROP cannot open the pages of the logistics; the colleague list has no logistics', async () => {
    for (const who of [U.operator, U.rop])
      await asUser(db, who, async (tx) => {
        await fails(tx, () => page(tx, 'give'), /FORBIDDEN/);
        await fails(tx, () => tx.q('select * from public.logistics_courier_day(current_date)'), /FORBIDDEN/);
        expect((await tx.q<{ id: string }>('select id from public.staff_list()')).map((s) => s.id)).not.toContain(U.logistics);
      });
    await asUser(db, U.admin, async (tx) => expect((await page(tx, 'way')).total).toBeGreaterThan(0));
  });

  it('the admin adds a logistics user', async () => {
    await asUser(db, U.admin, async (tx) => {
      const [r] = await tx.q<{ id: string }>('select public.admin_save_user($1, $2) as id', [
        { login: 'logist2', full_name: 'Ikkinchi Logist', role: 'logistics', is_active: true },
        'hash',
      ]);
      const [u] = await tx.q('select role from public.users where id = $1', [r!.id]);
      expect(u).toEqual({ role: 'logistics' });
    });
  });
});

it('orders written before this release count as confirmed', async () => {
  await asOwner(db, async (tx) => {
    const [n] = await tx.q<{ n: number }>(`select count(*)::int as n from public.orders where approval <> 'ok'`);
    expect(n!.n).toBe(0);
  });
});
