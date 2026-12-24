import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

/** U36: what the history of the new card needs: the value before, the result of a task, who has to do it. */
let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const one = async <T>(tx: Tx, sql: string, params: unknown[] = []) => (await tx.q<{ r: T }>(sql, params))[0]?.r as T;
const newLead = async (tx: Tx, name: string, phone: string) =>
  (await one<{ id: string }>(tx, 'select public.create_lead($1) as r', [{ full_name: name, phone }])).id;
const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const last = async (tx: Tx, lead: string, kind: string) =>
  (
    await tx.q<{ note: string | null; data: Record<string, unknown> | null }>(
      'select note, data from public.v_lead_events where lead_id = $1 and kind = $2 order by id desc limit 1',
      [lead, kind],
    )
  )[0]!;
const refused = async (tx: Tx, fn: () => Promise<unknown>, text: RegExp) => {
  await tx.exec('savepoint s');
  await expect(fn()).rejects.toThrow(text);
  await tx.exec('rollback to savepoint s');
};
const setTask = (tx: Tx, p: object) => one<string>(tx, 'select public.create_task($1) as r', [p]);

describe('changes keep the value before', () => {
  it('address: only what really changed, with what the new region emptied', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Tarix Bir', '97 004 64 01');
      const edit = (p: object) => tx.q('select public.update_lead($1, $2)', [id, p]);
      await edit({ region: 'Buxoro', district: 'Buxoro shahri' });
      expect((await last(tx, id, 'edited')).data!.changes).toEqual({
        region: [null, 'Buxoro'],
        district: [null, 'Buxoro shahri'],
      });
      await edit({ address: 'Navoiy 5' });
      await edit({ region: 'Navoiy' });
      expect((await last(tx, id, 'edited')).data!.changes).toEqual({
        region: ['Buxoro', 'Navoiy'],
        district: ['Buxoro shahri', null],
        address: ['Navoiy 5', null],
      });
      const [p] = await tx.q<{ id: string; name: string }>(
        'select id, name from public.products order by sort limit 1',
      );
      await edit({ product_id: p!.id });
      expect((await last(tx, id, 'edited')).data!.changes).toEqual({ product: [null, p!.name] });
      await edit({ product_id: p!.id });
      expect((await last(tx, id, 'edited')).data!.changes).toEqual({});
    });
  });

  it('health answers: the history has their names, never the answers', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Tarix Ikki', '97 004 64 02');
      await tx.q('select public.save_customer_profile($1, $2)', [id, { allergy: 'penitsillin', age: '40' }]);
      expect((await last(tx, id, 'edited')).data).toEqual({ fields: ['age', 'allergy'] });
      await tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', ' 150/95 ']);
      expect((await last(tx, id, 'edited')).data).toEqual({ fields: ['answers'] });
      const answers = () =>
        one(
          tx,
          'select answers as r from public.customer_profile where customer_id = (select customer_id from public.leads where id = $1)',
          [id],
        );
      expect(await answers()).toEqual({ 'bosim:0': '150/95' });
      const lines = () => one<string>(tx, 'select count(*) as r from public.lead_events where lead_id = $1', [id]);
      const before = await lines();
      await tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', '150/95']);
      expect(await lines()).toEqual(before);
      const log = await tx.q('select note, data from public.lead_events where lead_id = $1', [id]);
      expect(JSON.stringify(log)).not.toMatch(/penitsillin|150\/95/);
      await tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', '']);
      expect(await answers()).toEqual({});
      await refused(tx, () => tx.q('select public.save_script_answer($1, $2, $3)', [id, 'x', 'y']), /BAD_QUESTION/);

      await as(tx, DEMO_USERS.operator2);
      await refused(tx, () => tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', 'y']), /NOT_FOUND/);
      expect(
        await tx.q(
          'select answers from public.customer_profile p join public.leads l using (customer_id) where l.id = $1',
          [id],
        ),
      ).toEqual([]);
      // Invited with "@": reads the card, changes nothing.
      await as(tx, DEMO_USERS.operator);
      await tx.q('select public.add_note($1, $2, $3)', [
        id,
        '@Kamola qarang',
        { mentions: [{ id: DEMO_USERS.operator2, tag: 'Kamola' }] },
      ]);
      await as(tx, DEMO_USERS.operator2);
      await refused(tx, () => tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', 'y']), /NOT_FOUND/);
      await as(tx, DEMO_USERS.rop);
      await tx.q('select public.save_script_answer($1, $2, $3)', [id, 'bosim:0', '140']);
      expect(await answers()).toEqual({ 'bosim:0': '140' });
    });
  });
});

describe('tasks in the history', () => {
  it('the result and the next call stay with the closed task; the stage does not move', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Tarix Uch', '97 004 64 03');
      const task = await one<string>(tx, 'select id as r from public.tasks where lead_id = $1', [id]);
      const close = (p: object) => tx.q('select public.close_task($1, $2)', [task, p]);
      const next = inHours(1);
      await refused(tx, () => close({ result: 'zo‘r', next_due_at: next }), /BAD_RESULT/);
      await refused(tx, () => close({ result: 'talked' }), /NEED_NEXT/);
      await close({ result: 'no_answer', next_due_at: next });
      const e = await last(tx, id, 'task_done');
      expect(e.data).toMatchObject({ result: 'no_answer' });
      expect(new Date(e.data!.next as string).toISOString()).toBe(next);
      expect(await one(tx, 'select stage as r from public.leads where id = $1', [id])).toBe('new');
    });
  });

  it('a moved task is named', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Tarix To‘rt', '97 004 64 04');
      const t = await setTask(tx, { lead_id: id, title: 'Narxini aytish', due_at: inHours(2) });
      await tx.q('select public.reschedule_task($1, $2)', [t, inHours(5)]);
      expect((await last(tx, id, 'task_created')).data).toMatchObject({ title: 'Narxini aytish' });
    });
  });

  it('a task goes to me, to the operator of the client or to the ROP of the room, and to nobody else', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Tarix Besh', '97 004 64 05');
      const p = { lead_id: id, title: 'Chegirma so‘rash', due_at: inHours(2) };
      const who = (t: string) => one(tx, 'select assignee_id as r from public.tasks where id = $1', [t]);
      expect(await who(await setTask(tx, p))).toBe(DEMO_USERS.operator);
      expect(await who(await setTask(tx, { ...p, assignee_id: DEMO_USERS.rop }))).toBe(DEMO_USERS.rop);
      expect((await last(tx, id, 'task_created')).data).toMatchObject({ to: DEMO_USERS.rop });
      await refused(tx, () => setTask(tx, { ...p, assignee_id: DEMO_USERS.operator2 }), /BAD_ASSIGNEE/);
      await refused(tx, () => setTask(tx, { ...p, lead_id: null, assignee_id: DEMO_USERS.rop }), /BAD_ASSIGNEE/);
      await as(tx, DEMO_USERS.rop);
      expect(await who(await setTask(tx, p))).toBe(DEMO_USERS.operator);
      expect(await who(await setTask(tx, { ...p, assignee_id: DEMO_USERS.rop }))).toBe(DEMO_USERS.rop);
      await as(tx, DEMO_USERS.admin);
      expect(await who(await setTask(tx, { ...p, assignee_id: DEMO_USERS.admin }))).toBe(DEMO_USERS.admin);
    });
  });
});
