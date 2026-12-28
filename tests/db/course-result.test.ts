// B2.4, B2.5 (docs/loyiha.md 17): the answer of "Natija qo'ng'irog'i", and a new sale from the "Qayta sotuv" task.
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

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);

async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}

/** One order of the demo operator, delivered just now by the logistics; ends as the operator. */
async function delivered(tx: Tx) {
  await as(tx, DEMO_USERS.operator);
  const [o] = await tx.q<{ order_id: string; id: string }>(
    `select order_id, id from public.v_leads where stage = 'confirmed' and owner_id = $1
       and order_id in (select id from public.orders where delivery_state is null and approval = 'ok')
     order by created_at limit 1`,
    [DEMO_USERS.operator],
  );
  await as(tx, DEMO_USERS.logistics);
  const [k] = await tx.q<{ id: string }>('select id from public.couriers where is_active limit 1');
  const [d] = await tx.q<{ d: string }>(`select ((now() at time zone 'Asia/Tashkent')::date)::text as d`);
  await tx.q('select public.set_order_delivery($1, $2, $3)', [
    o!.order_id,
    'with_courier',
    { expected_version: 0, courier_id: k!.id, delivery_date: d!.d },
  ]);
  await tx.q('select public.set_order_delivery($1, $2, $3)', [o!.order_id, 'delivered', { expected_version: 1 }]);
  await as(tx, DEMO_USERS.operator);
  return { order: o!.order_id, lead: o!.id };
}
const taskOf = async (tx: Tx, order: string, step: 'result' | 'resale') =>
  (
    await tx.q<{ id: string }>('select task_id as id from public.v_course_tasks where order_id = $1 and step = $2', [
      order,
      step,
    ])
  )[0]?.id;
const save = async (tx: Tx, task: string, p: Record<string, unknown>) =>
  (
    await tx.q<{ r: { next_due_at?: string; to_rop?: boolean } }>('select public.save_course_result($1, $2) as r', [
      task,
      p,
    ])
  )[0]!.r;
const resultOf = async (tx: Tx, order: string) =>
  (
    await tx.q<{ result: string; note: string | null; created_by: string }>(
      'select result, note, created_by from public.course_results where order_id = $1',
      [order],
    )
  )[0];

describe('B2.4: the answer of the result call', () => {
  it('helped: kept with the words, the task is done; the history has no answer and no words', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await delivered(tx);
      const task = (await taskOf(tx, order, 'result'))!;
      await save(tx, task, { result: 'helped', note: '  Bosimi tushibdi  ' });
      expect(await resultOf(tx, order)).toEqual({
        result: 'helped',
        note: 'Bosimi tushibdi',
        created_by: DEMO_USERS.operator,
      });
      expect(await taskOf(tx, order, 'result')).toBeUndefined();
      const events = await tx.q<{ note: string; data: unknown }>(
        'select note, data from public.lead_events where lead_id = $1 order by id desc limit 3',
        [lead],
      );
      expect(events[0]!.data).toEqual({ result: 'talked' });
      expect(JSON.stringify(events)).not.toMatch(/Bosimi|helped/);
      await fails(tx, () => save(tx, task, { result: 'helped' }), /TASK_CLOSED/);
    });
  });

  it('a complaint needs words and goes to the ROP of the room as a task without them', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await delivered(tx);
      const task = (await taskOf(tx, order, 'result'))!;
      await fails(tx, () => save(tx, task, { result: 'complaint', note: ' ' }), /NOTE_REQUIRED/);
      await fails(tx, () => save(tx, task, { result: 'complaint', note: 'x'.repeat(501) }), /NOTE_LONG/);
      await fails(tx, () => save(tx, task, { result: 'zo‘r' }), /BAD_RESULT/);
      await fails(tx, () => save(tx, task, {}), /BAD_RESULT/);
      expect((await save(tx, task, { result: 'complaint', note: 'Oshqozoni og‘ribdi' })).to_rop).toBe(true);
      await as(tx, DEMO_USERS.rop);
      const [t] = await tx.q<{ title: string }>(
        `select title from public.tasks where lead_id = $1 and assignee_id = $2 and done_at is null`,
        [lead, DEMO_USERS.rop],
      );
      expect(t!.title).toBe('Shikoyat: mijoz bilan gaplashing');
      expect((await resultOf(tx, order))!.note).toBe('Oshqozoni og‘ribdi');
      const words = await tx.q(
        `select 1 from public.lead_events where lead_id = $1 and (note like '%Oshqozoni%' or data::text like '%Oshqozoni%')`,
        [lead],
      );
      expect(words).toEqual([]);
    });
  });

  it('the ROP who writes the complaint gets no task for it', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      const task = (await taskOf(tx, order, 'result'))!;
      await as(tx, DEMO_USERS.rop);
      expect((await save(tx, task, { result: 'complaint', note: 'Quti ezilgan' })).to_rop).toBe(false);
    });
  });

  it('a complaint written by the admin goes to the ROP; without a ROP the operator’s one goes to the admin', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      await as(tx, DEMO_USERS.admin);
      const p = { result: 'complaint', note: 'Quti ezilgan' };
      expect((await save(tx, (await taskOf(tx, order, 'result'))!, p)).to_rop).toBe(true);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await delivered(tx);
      await tx.exec('reset role');
      await tx.q(`update public.users set is_active = false where role = 'rop'`);
      await tx.exec('set local role authenticated');
      const p = { result: 'complaint', note: 'Quti ezilgan' };
      expect((await save(tx, (await taskOf(tx, order, 'result'))!, p)).to_rop).toBe(false);
      await as(tx, DEMO_USERS.admin);
      const [t] = await tx.q<{ who: string }>(
        `select assignee_id as who from public.tasks where lead_id = $1 and title like 'Shikoyat:%'`,
        [lead],
      );
      expect(t!.who).toBe(DEMO_USERS.admin);
    });
  });

  it('an answer from before Uspeshka was taken back is not the answer of the new delivery', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      await save(tx, (await taskOf(tx, order, 'result'))!, { result: 'helped' });
      const current = async () =>
        (await tx.q('select 1 from public.v_course_results where order_id = $1', [order])).length;
      expect(await current()).toBe(1);
      // now() stands still inside a test transaction: the earlier answer is moved back by hand.
      await tx.exec('reset role');
      await tx.q(`update public.course_results set created_at = now() - interval '1 day' where order_id = $1`, [order]);
      await tx.exec('set local role authenticated');
      expect(await current()).toBe(0);
    });
  });

  it('no answer: tomorrow at 10:00 again for the same person; after the third time it ends', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await delivered(tx);
      for (const again of [true, true, false]) {
        const task = (await taskOf(tx, order, 'result'))!;
        expect(task).toBeTruthy();
        expect(!!(await save(tx, task, { result: 'no_answer' })).next_due_at).toBe(again);
        if (!again) break;
        const [t] = await tx.q<{ ok: boolean; assignee_id: string }>(
          `select t.assignee_id, (t.due_at at time zone 'Asia/Tashkent')
              = ((now() at time zone 'Asia/Tashkent')::date + 1 + time '10:00') as ok
           from public.tasks t join public.v_course_tasks v on v.task_id = t.id where v.order_id = $1 and v.step = 'result'`,
          [order],
        );
        expect(t).toEqual({ ok: true, assignee_id: DEMO_USERS.operator });
      }
      expect(await taskOf(tx, order, 'result')).toBeUndefined();
      expect(await resultOf(tx, order)).toBeUndefined();
      expect(lead).toBeTruthy();
    });
  });

  it('cannot be finished without the answer; other tasks still can', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      const task = (await taskOf(tx, order, 'result'))!;
      await fails(tx, () => tx.q('select public.complete_task($1)', [task]), /NEED_COURSE_RESULT/);
      await fails(
        tx,
        () => tx.q('select public.close_task($1, $2)', [task, { result: 'talked' }]),
        /NEED_COURSE_RESULT/,
      );
      const resale = (await taskOf(tx, order, 'resale'))!;
      await fails(tx, () => save(tx, resale, { result: 'helped' }), /NOT_RESULT_CALL/);
      await tx.q('select public.complete_task($1)', [resale]);
      // The same words typed by hand are an ordinary task.
      const [own] = await tx.q<{ id: string }>('select public.create_task($1) as id', [
        { title: 'Natija qo‘ng‘irog‘i: o‘zim', due_at: new Date(Date.now() + 3600_000).toISOString() },
      ]);
      await tx.q('select public.complete_task($1)', [own!.id]);
    });
  });

  it('Uspeshka taken back also takes back the repeated call', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      await save(tx, (await taskOf(tx, order, 'result'))!, { result: 'no_answer' });
      await as(tx, DEMO_USERS.admin);
      await tx.q('select public.set_order_delivery($1, $2, $3)', [
        order,
        'undo',
        { expected_version: 2, note: 'Xato' },
      ]);
      const left = await tx.q(
        `select 1 from public.tasks t join public.orders o on o.lead_id = t.lead_id where o.id = $1
           and t.title like 'Natija%' and t.done_at is null and t.canceled_at is null`,
        [order],
      );
      expect(left).toEqual([]);
    });
  });

  it('another operator and the logistics neither see nor write it', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order } = await delivered(tx);
      const task = (await taskOf(tx, order, 'result'))!;
      const resale = (await taskOf(tx, order, 'resale'))!;
      for (const uid of [DEMO_USERS.operator2, DEMO_USERS.logistics]) {
        await as(tx, uid);
        await fails(tx, () => save(tx, task, { result: 'helped' }), /NOT_FOUND|FORBIDDEN|AUTH/);
        await fails(tx, () => tx.q('select public.start_resale($1)', [resale]), /NOT_FOUND|FORBIDDEN|AUTH/);
      }
      await as(tx, DEMO_USERS.operator);
      await save(tx, task, { result: 'not_yet' });
      for (const uid of [DEMO_USERS.operator2, DEMO_USERS.logistics]) {
        await as(tx, uid);
        expect(await resultOf(tx, order)).toBeUndefined();
      }
      await as(tx, DEMO_USERS.operator);
      await fails(tx, () => tx.q(`update public.course_results set result = 'helped'`), /permission denied/);
    });
  });
});

describe('B2.5: a new sale from the task', () => {
  it('opens the client in the Baza with the same product and finishes the task', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { order, lead } = await delivered(tx);
      const task = (await taskOf(tx, order, 'resale'))!;
      const [r] = await tx.q<{ r: { id: string } }>('select public.start_resale($1) as r', [task]);
      const [n] = await tx.q<Record<string, unknown>>(
        `select n.pipeline, n.stage, n.owner_id, n.customer_id = o.customer_id as same,
                n.product_id is not distinct from o.product_id as product
         from public.leads n, public.leads o where n.id = $1 and o.id = $2`,
        [r!.r.id, lead],
      );
      expect(n).toEqual({ pipeline: 'baza', stage: 'new', owner_id: DEMO_USERS.operator, same: true, product: true });
      expect(await taskOf(tx, order, 'resale')).toBeUndefined();
      await fails(tx, () => tx.q('select public.start_resale($1)', [task]), /NOT_FOUND/);
      await fails(
        tx,
        async () => tx.q('select public.start_resale($1)', [await taskOf(tx, order, 'result')]),
        /NOT_FOUND/,
      );
    });
  });
});

describe('B2.4: the report', () => {
  type Line = { name: string; delivered: number; asked: number; helped: number; not_yet: number; complaints: number };
  type Report = {
    totals: Line;
    by_operator: Line[];
    by_product: Line[];
    last_complaints: { lead_id: string; note: string; customer: string }[];
  };
  const report = async (tx: Tx) =>
    (
      await tx.q<{ r: Report }>(
        `select public.course_report((now() at time zone 'Asia/Tashkent')::date - 60, (now() at time zone 'Asia/Tashkent')::date) as r`,
      )
    )[0]!.r;

  it('counts answers once, every cut adds up, a complaint is listed; a room sees only its own', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await as(tx, DEMO_USERS.rop);
      const before = await report(tx);
      const { order, lead } = await delivered(tx);
      await save(tx, (await taskOf(tx, order, 'result'))!, { result: 'complaint', note: 'Ta’mi yoqmadi' });
      await as(tx, DEMO_USERS.rop);
      const r = await report(tx);
      expect(r.totals.delivered).toBe(before.totals.delivered + 1);
      expect(r.totals.asked).toBe(before.totals.asked + 1);
      expect(r.totals.complaints).toBe(before.totals.complaints + 1);
      expect(r.totals.asked).toBe(r.totals.helped + r.totals.not_yet + r.totals.complaints);
      for (const cut of [r.by_operator, r.by_product])
        for (const k of ['delivered', 'asked', 'helped', 'not_yet', 'complaints'] as const)
          expect(cut.reduce((s, x) => s + x[k], 0)).toBe(r.totals[k]);
      expect(r.last_complaints[0]).toMatchObject({ lead_id: lead, note: 'Ta’mi yoqmadi' });
      await as(tx, DEMO_USERS.operator2);
      expect((await report(tx)).last_complaints.some((c) => c.lead_id === lead)).toBe(false);
    });
  });
});
