// B1 (docs/loyiha.md 17): COD delivery by the company's own couriers.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const as = async (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);

const saveCourier = async (tx: Tx, p: Record<string, unknown>) =>
  (await tx.q<{ id: string }>('select public.admin_save_courier($1) as id', [p]))[0]!.id;

/** Expect a database error without aborting the test transaction. */
async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}

type Res = { state: string; version: number };
/** The logistics marks each step, the ROP cancels; then the test goes on as the same user (B1.4). */
async function by<T>(tx: Tx, uid: string, run: () => Promise<T>): Promise<T> {
  const [me] = await tx.q<{ v: string }>(`select current_setting('request.jwt.claims', true) as v`);
  await as(tx, uid);
  const r = await run();
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [me!.v]);
  return r;
}
const move = async (tx: Tx, order: string, state: string, p: Record<string, unknown> = {}) =>
  by(
    tx,
    state === 'canceled' ? DEMO_USERS.rop : DEMO_USERS.logistics,
    async () => (await tx.q<{ r: Res }>('select public.set_order_delivery($1, $2, $3) as r', [order, state, p]))[0]!.r,
  );

/** A confirmed order of the demo operator, plus an active courier (admin adds it). */
async function setup(tx: Tx) {
  await as(tx, DEMO_USERS.admin);
  const courier = await saveCourier(tx, { full_name: 'Sardor Kuryer', phone: '90 111 22 33' });
  await as(tx, DEMO_USERS.operator);
  const [o] = await tx.q<{ order_id: string; id: string }>(
    `select order_id, id from public.v_leads where stage = 'confirmed' and owner_id = $1 and order_id is not null
     order by created_at limit 1`,
    [DEMO_USERS.operator],
  );
  return { courier, order: o!.order_id, lead: o!.id };
}

const tomorrow = () => {
  const d = new Date(Date.now() + 36 * 3600_000);
  return d.toISOString().slice(0, 10);
};

describe('couriers (admin list)', () => {
  it('admin adds and edits a courier; the phone is stored as +998…; everyone signed in can read the list', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const id = await saveCourier(tx, { full_name: '  Jasur  ', phone: '+998 (93) 555-44-33' });
      const [c] = await tx.q<{ full_name: string; phone: string; is_active: boolean }>(
        'select full_name, phone, is_active from public.couriers where id = $1',
        [id],
      );
      expect(c).toEqual({ full_name: 'Jasur', phone: '+998935554433', is_active: true });
      await saveCourier(tx, { id, full_name: 'Jasur T.', phone: '935554433', is_active: false });
      const [d] = await tx.q<{ full_name: string; is_active: boolean }>(
        'select full_name, is_active from public.couriers where id = $1',
        [id],
      );
      expect(d).toEqual({ full_name: 'Jasur T.', is_active: false });
      await as(tx, DEMO_USERS.operator);
      expect((await tx.q('select id from public.couriers where id = $1', [id])).length).toBe(1);
    });
  });

  it('checks name and phone; an operator cannot add or change couriers directly', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await fails(tx, () => saveCourier(tx, { full_name: '', phone: '901112233' }), /COURIER_NAME/);
      await fails(tx, () => saveCourier(tx, { full_name: 'Ali', phone: '123' }), /BAD_PHONE/);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await fails(tx, () => saveCourier(tx, { full_name: 'Ali', phone: '901112233' }), /FORBIDDEN/);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await fails(
        tx,
        () => tx.q(`insert into public.couriers (full_name, phone) values ('X', '+998901112233')`),
        /permission denied/,
      );
    });
  });
});

describe('order delivery states (Zakaz → Kuryerga berildi → Uspeshka / Atkaz / Bekor)', () => {
  it('hands the order to a courier with a date, then marks it delivered; each step is in history', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { courier, order, lead } = await setup(tx);
      await fails(tx, () => move(tx, order, 'delivered', { expected_version: 0 }), /DELIVERY_TRANSITION/);
      await fails(tx, () => move(tx, order, 'with_courier', { expected_version: 0 }), /COURIER_REQUIRED/);
      await fails(
        tx,
        () => move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier }),
        /DATE_REQUIRED/,
      );
      await fails(
        tx,
        () =>
          move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: '2020-01-01' }),
        /DATE_PAST/,
      );
      const day = tomorrow();
      expect(
        await move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: day }),
      ).toEqual({ state: 'with_courier', version: 1 });
      // A second tab with the old version cannot overwrite it.
      await fails(tx, () => move(tx, order, 'canceled', { expected_version: 0 }), /STALE_DELIVERY/);
      expect(await move(tx, order, 'delivered', { expected_version: 1 })).toEqual({ state: 'delivered', version: 2 });
      const [o] = await tx.q<{ delivery_state: string; courier_id: string; delivery_date: string; delivered: boolean }>(
        `select delivery_state, courier_id, delivery_date::text, delivered_at is not null as delivered
         from public.orders where id = $1`,
        [order],
      );
      expect(o).toEqual({ delivery_state: 'delivered', courier_id: courier, delivery_date: day, delivered: true });
      // Delivered is final.
      for (const s of ['with_courier', 'returned', 'canceled'])
        await fails(
          tx,
          () => move(tx, order, s, { expected_version: 2, reason: 'other', note: 'x' }),
          /DELIVERY_TRANSITION/,
        );
      const ev = await tx.q<{ kind: string; data: { delivery: string; courier?: string } }>(
        `select kind, data from public.lead_events where lead_id = $1 and kind = 'delivery' order by id`,
        [lead],
      );
      expect(ev.map((e) => e.data.delivery)).toEqual(['with_courier', 'delivered']);
      expect(ev[0]!.data.courier).toBe('Sardor Kuryer');
    });
  });

  it('a return needs a reason ("Boshqa" needs a note) and gives the operator a "Qayta aloqa" task', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { courier, order, lead } = await setup(tx);
      await move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: tomorrow() });
      await fails(tx, () => move(tx, order, 'returned', { expected_version: 1 }), /REASON_REQUIRED/);
      await fails(tx, () => move(tx, order, 'returned', { expected_version: 1, reason: 'bad' }), /REASON_REQUIRED/);
      await fails(tx, () => move(tx, order, 'returned', { expected_version: 1, reason: 'other' }), /NOTE_REQUIRED/);
      await move(tx, order, 'returned', { expected_version: 1, reason: 'not_home' });
      const [o] = await tx.q<{ delivery_state: string; return_reason: string }>(
        'select delivery_state, return_reason from public.orders where id = $1',
        [order],
      );
      expect(o).toEqual({ delivery_state: 'returned', return_reason: 'not_home' });
      const tasks = await tx.q<{ id: string; kind: string; title: string; assignee_id: string }>(
        `select id, kind, title, assignee_id from public.tasks where lead_id = $1 and done_at is null and canceled_at is null`,
        [lead],
      );
      expect(tasks).toHaveLength(1);
      expect(tasks[0]).toMatchObject({ kind: 'other', assignee_id: DEMO_USERS.operator });
      expect(tasks[0]!.title).toBe('Qayta aloqa: buyurtma qaytdi (Uyda yo‘q)');
      // The operator closes it after the call.
      await tx.q('select public.complete_task($1)', [tasks[0]!.id]);
      // After the call the order can go out again.
      expect(
        await move(tx, order, 'with_courier', { expected_version: 2, courier_id: courier, delivery_date: tomorrow() }),
      ).toEqual({ state: 'with_courier', version: 3 });
      const [ev] = await tx.q<{ note: string | null; data: { reason: string } }>(
        `select note, data from public.lead_events where lead_id = $1 and kind = 'delivery' and data->>'delivery' = 'returned'`,
        [lead],
      );
      expect(ev!.data.reason).toBe('not_home');
    });
  });

  it('a return on a lead without an owner gives the task to the ROP of the room, never to the logistics', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { courier, order, lead } = await setup(tx);
      await tx.exec('reset role');
      await tx.q('update public.leads set owner_id = null where id = $1', [lead]);
      await tx.exec('set local role authenticated');
      await move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: tomorrow() });
      await move(tx, order, 'returned', { expected_version: 1, reason: 'phone_off' });
      await as(tx, DEMO_USERS.admin);
      const [t] = await tx.q<{ assignee_id: string }>(
        `select assignee_id from public.tasks where lead_id = $1 and done_at is null and canceled_at is null`,
        [lead],
      );
      expect(t!.assignee_id).toBe(DEMO_USERS.rop);
    });
  });

  it('cancels an order that was not sent; an inactive courier cannot be chosen', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { courier, order } = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      await saveCourier(tx, { id: courier, full_name: 'Sardor Kuryer', phone: '901112233', is_active: false });
      await as(tx, DEMO_USERS.operator);
      await fails(
        tx,
        () => move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: tomorrow() }),
        /COURIER_REQUIRED/,
      );
      expect(await move(tx, order, 'canceled', { expected_version: 0, note: 'Mijoz pul yo‘q dedi' })).toEqual({
        state: 'canceled',
        version: 1,
      });
      await fails(tx, () => move(tx, order, 'with_courier', { expected_version: 1 }), /DELIVERY_TRANSITION/);
    });
  });

  it('another operator cannot touch the order, and nobody writes delivery columns directly', async () => {
    let order = '';
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      order = (await setup(tx)).order;
    });
    await asUser(db, DEMO_USERS.operator2, async (tx) => {
      await fails(
        tx,
        () => tx.q(`select public.set_order_delivery($1, 'canceled', '{"expected_version":0}')`, [order]),
        /NOT_FOUND/,
      );
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await fails(
        tx,
        () => tx.q(`update public.orders set delivery_state = 'delivered' where id = $1`, [order]),
        /permission denied/,
      );
    });
  });

  it('the lead card shows the delivery state, courier and reason', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { courier, order, lead } = await setup(tx);
      await move(tx, order, 'with_courier', { expected_version: 0, courier_id: courier, delivery_date: tomorrow() });
      const { leadCard } = await import('@/features/leads/queries');
      const card = await leadCard(tx, lead);
      expect(card?.order).toMatchObject({
        id: order,
        delivery_state: 'with_courier',
        delivery_version: 1,
        courier_id: courier,
        courier_name: 'Sardor Kuryer',
        return_reason: null,
      });
    });
  });
});
