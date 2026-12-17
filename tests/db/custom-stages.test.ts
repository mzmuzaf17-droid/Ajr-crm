// B2: the admin adds an open stage; a lead moves into it like "Qayta aloqa" (date + call task).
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
const myLead = async (tx: Tx) =>
  (
    await tx.q<{ id: string }>(`select id from public.leads where owner_id = $1 and stage = 'no_answer' limit 1`, [
      U.operator,
    ])
  )[0]!.id;

// ALTER TYPE ... ADD VALUE is usable only after commit, so the stage is added in its own transaction.
let code = '';
beforeAll(async () => {
  await db.tx(async (tx) => {
    await as(tx, U.admin);
    code = (await tx.q<{ c: string }>(`select public.admin_add_stage('Narx so‘radi') as c`))[0]!.c;
  });
});

describe('custom stages', () => {
  it('is open, sits before "Buyurtma berildi", and a move needs a date and makes a call task', async () => {
    expect(code).toMatch(/^s_[a-z0-9]{6}$/);
    await asOwner(db, async (tx) => {
      const st = await tx.q<{ code: string; kind: string }>(
        `select code, kind from public.funnel_stages order by sort`,
      );
      const codes = st.map((s) => s.code);
      expect(st.find((s) => s.code === code)!.kind).toBe('open');
      expect(codes.indexOf(code)).toBeLessThan(codes.indexOf('confirmed'));
      expect(codes.indexOf(code)).toBeGreaterThan(codes.indexOf('almost'));
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(tx.q(`select public.change_stage($1, $2, '{}')`, [await myLead(tx), code])).rejects.toThrow(
        /DUE_REQUIRED/,
      );
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const lead = await myLead(tx);
      await tx.q(`select public.change_stage($1, $2, jsonb_build_object('due_at', now() + interval '1 day'))`, [
        lead,
        code,
      ]);
      const [l] = await tx.q<{ stage: string; is_open: boolean; next_task_kind: string }>(
        'select stage, is_open, next_task_kind from public.v_leads where id = $1',
        [lead],
      );
      expect(l).toEqual({ stage: code, is_open: true, next_task_kind: 'callback' });
    });
  });

  it('only the admin adds; a stage with open leads cannot be switched off', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.rop);
      await expect(tx.q(`select public.admin_add_stage('X')`)).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const lead = await myLead(tx);
      await tx.q(`select public.change_stage($1, $2, jsonb_build_object('due_at', now() + interval '1 day'))`, [
        lead,
        code,
      ]);
      await as(tx, U.admin);
      await expect(tx.q('select public.admin_set_stage_active($1, false)', [code])).rejects.toThrow(/ochiq lid/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await tx.q('select public.admin_set_stage_active($1, false)', [code]);
      expect(
        (await tx.q<{ a: boolean }>('select is_active as a from public.funnel_stages where code = $1', [code]))[0]!.a,
      ).toBe(false);
      await expect(tx.q(`select public.admin_set_stage_active('callback', false)`)).rejects.toThrow(/Asosiy/);
    });
  });
});
