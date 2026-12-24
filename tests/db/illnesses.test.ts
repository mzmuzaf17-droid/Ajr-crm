import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

/** U37: the illnesses of a client, with symptoms and stage; kept in the questionnaire, never in the history. */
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
const refused = async (tx: Tx, fn: () => Promise<unknown>, text: RegExp) => {
  await tx.exec('savepoint s');
  await expect(fn()).rejects.toThrow(text);
  await tx.exec('rollback to savepoint s');
};
const mark = (tx: Tx, id: string, illness: string, p: unknown) =>
  tx.q('select public.save_illness($1, $2, $3)', [id, illness, p]);
const profile = async (tx: Tx, id: string) =>
  (
    await tx.q<{ illnesses: unknown; problem: string | null }>(
      'select illnesses, problem from public.customer_profile p join public.leads l using (customer_id) where l.id = $1',
      [id],
    )
  )[0];
const lines = (tx: Tx, id: string) =>
  tx.q<{ note: string; data: unknown }>(
    `select note, data from public.lead_events where lead_id = $1 and kind = 'edited' order by id`,
    [id],
  );

describe('save_illness', () => {
  it('keeps symptoms and stage, fills an empty problem, and the history has no answer in it', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kasallik Bir', '97 004 65 01');
      const bosim = { symptoms: ['Bosh aylanishi'], stage: '2-daraja' };
      await mark(tx, id, 'bosim', { ...bosim, name: 'Qon bosimi' });
      expect(await profile(tx, id)).toEqual({ illnesses: { bosim }, problem: 'Qon bosimi' });
      // The same again: no new line.
      await mark(tx, id, 'bosim', { ...bosim, name: 'Qon bosimi' });
      await mark(tx, id, 'uyqu', { symptoms: [], stage: null, name: 'Uyqusizlik' });
      expect(await profile(tx, id)).toEqual({
        illnesses: { bosim, uyqu: { symptoms: [], stage: null } },
        problem: 'Qon bosimi',
      });
      await mark(tx, id, 'bosim', null);
      expect(await profile(tx, id)).toMatchObject({ illnesses: { uyqu: {} } });
      await mark(tx, id, 'bosim', null);
      const log = await lines(tx, id);
      expect(log.map((e) => e.data)).toEqual([
        { fields: ['illnesses', 'problem'] },
        { fields: ['illnesses'] },
        { fields: ['illnesses'] },
      ]);
      expect(JSON.stringify(log)).not.toMatch(/bosim|aylanishi|daraja/i);
    });
  });

  it('refuses what is not a list of short words', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kasallik Ikki', '97 004 65 02');
      for (const [illness, p] of [
        ['Bosim 1', { symptoms: [] }],
        ['bosim', { symptoms: 'bosh' }],
        ['bosim', { symptoms: [1] }],
        ['bosim', { symptoms: ['x'.repeat(81)] }],
        ['bosim', { symptoms: Array(21).fill('x') }],
        ['bosim', { symptoms: [], stage: 'x'.repeat(81) }],
        ['bosim', ['x']],
      ] as const)
        await refused(tx, () => mark(tx, id, illness, p), /BAD_ILLNESS/);
      for (let i = 0; i < 30; i++) await mark(tx, id, `aa${String.fromCharCode(97 + (i % 26), 97 + i / 26)}`, {});
      await refused(tx, () => mark(tx, id, 'bosim', {}), /TOO_MANY/);
    });
  });

  it('only who works with the client: a colleague and an invited one cannot, the ROP and the admin can', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kasallik Uch', '97 004 65 03');
      await mark(tx, id, 'bosim', { symptoms: [] });
      await as(tx, DEMO_USERS.operator2);
      await refused(tx, () => mark(tx, id, 'bosim', null), /NOT_FOUND/);
      expect(await profile(tx, id)).toBeUndefined();
      await as(tx, DEMO_USERS.operator);
      await tx.q('select public.add_note($1, $2, $3)', [
        id,
        '@Kamola qarang',
        { mentions: [{ id: DEMO_USERS.operator2, tag: 'Kamola' }] },
      ]);
      await as(tx, DEMO_USERS.operator2);
      await refused(tx, () => mark(tx, id, 'bosim', null), /NOT_FOUND/);
      await as(tx, DEMO_USERS.rop);
      await mark(tx, id, 'diabet', { symptoms: ['Chanqash'] });
      await as(tx, DEMO_USERS.admin);
      await mark(tx, id, 'bosim', null);
      expect(await profile(tx, id)).toMatchObject({ illnesses: { diabet: { symptoms: ['Chanqash'] } } });
    });
  });

  it('the ROP of another room and an anonymous caller are refused', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kasallik To‘rt', '97 004 65 04');
      await tx.q('reset role');
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('Boshqa xona') returning id`);
      await tx.q('update public.users set room_id = $1 where id = $2', [room!.id, DEMO_USERS.rop]);
      await tx.q('set local role authenticated');
      await as(tx, DEMO_USERS.rop);
      await refused(tx, () => mark(tx, id, 'bosim', { symptoms: [] }), /NOT_FOUND/);
      await tx.q('set local role anon');
      await refused(tx, () => mark(tx, id, 'bosim', { symptoms: [] }), /permission denied/);
    });
  });
});
