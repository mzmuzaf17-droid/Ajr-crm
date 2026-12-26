// B2.1 (docs/loyiha.md 17): product course length, course end date, follow-up tasks after delivery.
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

async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}

/** The logistics marks each step (B1.4); then the test goes on as the same user. */
async function move(tx: Tx, order: string, state: string, p: Record<string, unknown> = {}) {
  const [me] = await tx.q<{ v: string }>(`select current_setting('request.jwt.claims', true) as v`);
  await as(tx, DEMO_USERS.logistics);
  await tx.q('select public.set_order_delivery($1, $2, $3)', [order, state, p]);
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [me!.v]);
}

const today = async (tx: Tx) =>
  (await tx.q<{ d: string }>(`select ((now() at time zone 'Asia/Tashkent')::date)::text as d`))[0]!.d;
const plus = (iso: string, days: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** An undelivered confirmed order of the demo operator, its items set as given, handed to a courier. */
async function handed(tx: Tx, items: { days: number; qty: number }[]) {
  await as(tx, DEMO_USERS.admin);
  const courier = (
    await tx.q<{ id: string }>(
      `select public.admin_save_courier('{"full_name":"Kurs Kuryer","phone":"901234567"}') as id`,
    )
  )[0]!.id;
  const products = await tx.q<{ id: string; name: string; price: number; sort: number }>(
    'select id, name, price, sort from public.products order by sort limit $1',
    [items.length],
  );
  for (const [i, p] of products.entries())
    await tx.q('select public.admin_save_product($1)', [{ ...p, is_active: true, course_days: items[i]!.days }]);
  await as(tx, DEMO_USERS.operator);
  const [o] = await tx.q<{ order_id: string; id: string }>(
    `select order_id, id from public.v_leads where stage = 'confirmed' and owner_id = $1 and order_id is not null
       and order_id in (select id from public.orders where delivery_state is null)
     order by created_at limit 1`,
    [DEMO_USERS.operator],
  );
  // Test setup only: replace the order lines directly as the table owner.
  await tx.exec('reset role');
  await tx.q('delete from public.order_items where order_id = $1', [o!.order_id]);
  for (const [i, p] of products.entries())
    await tx.q('insert into public.order_items (order_id, product_id, qty) values ($1, $2, $3)', [
      o!.order_id,
      p.id,
      items[i]!.qty,
    ]);
  await tx.exec('set local role authenticated');
  await move(tx, o!.order_id, 'with_courier', {
    expected_version: 0,
    courier_id: courier,
    delivery_date: await today(tx),
  });
  return { order: o!.order_id, lead: o!.id };
}

type Task = { title: string; day: string; hour: number; assignee_id: string; kind: string };
const tasksOf = (tx: Tx, lead: string) =>
  tx.q<Task>(
    `select title, kind, assignee_id, ((due_at at time zone 'Asia/Tashkent')::date)::text as day,
            extract(hour from due_at at time zone 'Asia/Tashkent')::int as hour
     from public.tasks where lead_id = $1 and done_at is null and canceled_at is null order by due_at`,
    [lead],
  );

describe('product course length (admin)', () => {
  it('every product has 30 days per unit by default; admin changes it; 1–365 only', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const ps = await tx.q<{ course_days: number }>('select course_days from public.products');
      expect(ps.length).toBeGreaterThan(0);
      expect(ps.every((p) => p.course_days === 30)).toBe(true);
      const [p] = await tx.q<{ id: string; name: string; price: number; sort: number }>(
        'select id, name, price, sort from public.products order by sort limit 1',
      );
      await tx.q('select public.admin_save_product($1)', [{ ...p, is_active: true, course_days: 45 }]);
      expect(
        (await tx.q<{ c: number }>('select course_days as c from public.products where id = $1', [p!.id]))[0]!.c,
      ).toBe(45);
      // No course_days in the request: keeps what is saved.
      await tx.q('select public.admin_save_product($1)', [{ ...p, is_active: true }]);
      expect(
        (await tx.q<{ c: number }>('select course_days as c from public.products where id = $1', [p!.id]))[0]!.c,
      ).toBe(45);
      await fails(tx, () => tx.q('select public.admin_save_product($1)', [{ ...p, course_days: 0 }]), /COURSE_DAYS/);
      await fails(tx, () => tx.q('select public.admin_save_product($1)', [{ ...p, course_days: 366 }]), /COURSE_DAYS/);
      const id = (
        await tx.q<{ id: string }>(
          `select public.admin_save_product('{"name":"Yangi kurs mahsulot","price":1000}') as id`,
        )
      )[0]!.id;
      expect(
        (await tx.q<{ c: number }>('select course_days as c from public.products where id = $1', [id]))[0]!.c,
      ).toBe(30);
    });
  });

  it('an operator cannot change products', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await fails(tx, () => tx.q(`select public.admin_save_product('{"name":"X","course_days":10}')`), /FORBIDDEN/);
    });
  });
});

describe('course end and follow-up tasks on delivery', () => {
  it('delivered: course end = today + the longest line (qty × days); result call in 3 days; re-sale 5 days before the end', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await handed(tx, [
        { days: 30, qty: 2 },
        { days: 20, qty: 1 },
      ]);
      const before = (await tasksOf(tx, lead)).length;
      await move(tx, order, 'delivered', { expected_version: 1 });
      const d = await today(tx);
      const [o] = await tx.q<{ course_end: string }>('select course_end::text from public.orders where id = $1', [
        order,
      ]);
      expect(o!.course_end).toBe(plus(d, 60));
      const tasks = await tasksOf(tx, lead);
      expect(tasks.length).toBe(before + 2);
      const result = tasks.find((t) => t.title.startsWith('Natija qo‘ng‘irog‘i'))!;
      const resale = tasks.find((t) => t.title.startsWith('Qayta sotuv'))!;
      expect(result).toMatchObject({ day: plus(d, 3), hour: 10, kind: 'other', assignee_id: DEMO_USERS.operator });
      expect(resale).toMatchObject({ day: plus(d, 55), hour: 10, kind: 'other', assignee_id: DEMO_USERS.operator });
      expect(resale.title).toContain(plus(d, 60).split('-').reverse().join('.'));
      // History keeps the course end.
      const [e] = await tx.q<{ data: { course_end?: string } }>(
        `select data from public.lead_events where lead_id = $1 and kind = 'delivery' order by id desc limit 1`,
        [lead],
      );
      expect(e!.data.course_end).toBe(plus(d, 60));
    });
  });

  it('a short course: the re-sale call is not earlier than the day after the result call', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await handed(tx, [{ days: 5, qty: 1 }]);
      await move(tx, order, 'delivered', { expected_version: 1 });
      const d = await today(tx);
      const resale = (await tasksOf(tx, lead)).find((t) => t.title.startsWith('Qayta sotuv'))!;
      expect(resale.day).toBe(plus(d, 4));
    });
  });

  it('a returned order gets no course end and no course tasks; the product setting change later does not move a saved end', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await handed(tx, [{ days: 30, qty: 1 }]);
      await move(tx, order, 'returned', { expected_version: 1, reason: 'not_home' });
      const [o] = await tx.q<{ course_end: string | null }>('select course_end from public.orders where id = $1', [
        order,
      ]);
      expect(o!.course_end).toBeNull();
      const titles = (await tasksOf(tx, lead)).map((t) => t.title);
      expect(titles.some((t) => t.startsWith('Qayta sotuv') || t.startsWith('Natija'))).toBe(false);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await handed(tx, [{ days: 30, qty: 1 }]);
      await move(tx, order, 'delivered', { expected_version: 1 });
      await as(tx, DEMO_USERS.admin);
      const [p] = await tx.q<{ id: string; name: string; price: number; sort: number }>(
        'select id, name, price, sort from public.products order by sort limit 1',
      );
      await tx.q('select public.admin_save_product($1)', [{ ...p, is_active: true, course_days: 90 }]);
      const [o] = await tx.q<{ course_end: string }>('select course_end::text from public.orders where id = $1', [
        order,
      ]);
      expect(o!.course_end).toBe(plus(await today(tx), 30));
    });
  });

  it('demo data: older delivered orders already have a course end', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const [r] = await tx.q<{ n: number; missing: number }>(
        `select count(*)::int as n, count(*) filter (where course_end is null)::int as missing
         from public.orders where delivery_state = 'delivered'`,
      );
      expect(r!.n).toBeGreaterThan(0);
      expect(r!.missing).toBe(0);
    });
  });
});
