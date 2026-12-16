// Backend plan step 7: extra lead fields the admin defines (text, number, date, select; "maxfiy" kept out of history).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);
const field = (tx: Tx, f: object) => tx.q('select public.admin_save_field($1)', [f]);
const save = (tx: Tx, lead: string, v: object) => tx.q('select public.save_lead_extra($1, $2)', [lead, v]);
const myLead = async (tx: Tx) =>
  (await tx.q<{ id: string }>(`select id from public.leads where owner_id = $1 limit 1`, [U.operator]))[0]!.id;

async function defs(tx: Tx) {
  await as(tx, U.admin);
  await field(tx, { code: 'shahar', label: 'Shahar', kind: 'select', options: ['Toshkent', 'Samarqand'] });
  await field(tx, { code: 'vazn', label: 'Vazni (kg)', kind: 'number', is_secret: true });
  await field(tx, { code: 'tugilgan', label: 'Tug‘ilgan sana', kind: 'date' });
}

describe('custom fields', () => {
  it('only the admin defines fields; codes are checked', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(field(tx, { code: 'x', label: 'X', kind: 'text' })).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(field(tx, { code: 'Bad code', label: 'X', kind: 'text' })).rejects.toThrow(/Kod/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(field(tx, { code: 'r', label: 'R', kind: 'select', options: [] })).rejects.toThrow(/Variant/);
    });
  });

  it('the owner fills values; each kind is checked; empty removes; history has no secret value', async () => {
    await asOwner(db, async (tx) => {
      await defs(tx);
      await as(tx, U.operator);
      const lead = await myLead(tx);
      await save(tx, lead, { shahar: 'Toshkent', vazn: '72.5', tugilgan: '1980-05-01' });
      const [l] = await tx.q<{ extra: Record<string, string> }>('select extra from public.leads where id = $1', [lead]);
      expect(l!.extra).toEqual({ shahar: 'Toshkent', vazn: '72.5', tugilgan: '1980-05-01' });
      const [e] = await tx.q<{ data: unknown }>(
        `select data from public.lead_events where lead_id = $1 and kind = 'edited' order by id desc limit 1`,
        [lead],
      );
      expect(e!.data).toEqual({ extra: { shahar: 'Toshkent', vazn: null, tugilgan: '1980-05-01' } });
      await save(tx, lead, { shahar: '' });
      const [l2] = await tx.q<{ extra: Record<string, string> }>('select extra from public.leads where id = $1', [
        lead,
      ]);
      expect(l2!.extra).toEqual({ vazn: '72.5', tugilgan: '1980-05-01' });
    });
    for (const bad of [{ shahar: 'Buxoro' }, { vazn: 'ko‘p' }, { tugilgan: '2020-13-01' }, { yoq: '1' }])
      await asOwner(db, async (tx) => {
        await defs(tx);
        await as(tx, U.operator);
        await expect(save(tx, await myLead(tx), bad)).rejects.toThrow();
      });
  });

  it("someone else's lead is not found", async () => {
    await asOwner(db, async (tx) => {
      await defs(tx);
      await as(tx, U.operator);
      const lead = await myLead(tx);
      await as(tx, U.operator2);
      await expect(save(tx, lead, { shahar: 'Toshkent' })).rejects.toThrow(/topilmadi/);
    });
  });
});
