// MVP step 5 (docs/loyiha.md 17): repeat application rule — 1 week from the last application of the phone.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

type R = { id: string; duplicate: boolean; repeat: boolean };
const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);
const owner = (tx: Tx) => tx.q(`select set_config('role', 'postgres', true)`);
const create = async (tx: Tx, phone: string) =>
  (await tx.q<{ r: R }>('select public.create_lead($1) as r', [{ full_name: 'Takror Mijoz', phone }]))[0]!.r;
const inbound = async (tx: Tx, phone: string) =>
  (await tx.q<{ r: R }>(`select public.ingest_lead('demo-website', $1) as r`, [{ full_name: 'Sayt', phone }]))[0]!.r;
const refuse = (tx: Tx, id: string) =>
  tx.q(`select public.change_stage($1, 'refused', '{"reason":"expensive"}')`, [id]);
const leadsOf = async (tx: Tx, phone: string) =>
  tx.q<{ id: string; stage: string }>(
    `select l.id, l.stage::text from public.leads l join public.customers c on c.id = l.customer_id
     where c.phone_e164 = $1 and l.pipeline = 'lidlar' order by l.created_at`,
    [phone],
  );
const ageLastApplication = (tx: Tx, id: string, days: number) =>
  tx.q(`update public.leads set last_applied_at = now() - make_interval(days => $2) where id = $1`, [id, days]);

describe('1-week repeat rule', () => {
  it('within a week of the last application a closed lead gets a note, no new lead', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const a = await create(tx, '+998935550101');
      await refuse(tx, a.id);
      const b = await create(tx, '+998935550101');
      expect(b).toMatchObject({ id: a.id, duplicate: true });
      await owner(tx);
      expect(await leadsOf(tx, '+998935550101')).toEqual([{ id: a.id, stage: 'refused' }]);
      const [e] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'repeat'`,
        [a.id],
      );
      expect(e!.n).toBe(1);
    });
  });

  it('a week or more after the last application a new lead opens, even after "Rad etildi"', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const a = await create(tx, '+998935550102');
      await refuse(tx, a.id);
      await owner(tx);
      await ageLastApplication(tx, a.id, 7);
      await as(tx, U.operator);
      const b = await create(tx, '+998935550102');
      expect(b).toMatchObject({ duplicate: false, repeat: true });
      expect(b.id).not.toBe(a.id);
    });
  });

  it('a repeat application moves the last-application time, so the week counts from it', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const a = await create(tx, '+998935550103');
      await refuse(tx, a.id);
      await owner(tx);
      await ageLastApplication(tx, a.id, 6);
      expect((await inbound(tx, '+998935550103')).duplicate).toBe(true);
      const [l] = await tx.q<{ fresh: boolean }>(
        `select last_applied_at > now() - interval '1 minute' as fresh from public.leads where id = $1`,
        [a.id],
      );
      expect(l!.fresh).toBe(true);
    });
  });

  it('import skips a phone that applied within a week and leaves that lead as it was', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.rop);
      const a = await create(tx, '+998935550104');
      await refuse(tx, a.id);
      const [r] = await tx.q<{ r: { created: number; duplicates: number } }>('select public.import_leads($1) as r', [
        [{ row: 2, full_name: 'Import', phone: '+998935550104', stage: 'callback' }],
      ]);
      expect(r!.r).toMatchObject({ created: 0, duplicates: 1 });
      await owner(tx);
      expect(await leadsOf(tx, '+998935550104')).toEqual([{ id: a.id, stage: 'refused' }]);
    });
  });
});

describe('distribution (step 6): only the ROP assigns, the lead stays in its room', () => {
  it('an inbound lead stays unassigned even when the room has one operator', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('update public.users set is_active = false where id = $1', [U.operator2]);
      const r = await inbound(tx, '+998935550201');
      const [l] = await tx.q<{ owner_id: string | null }>('select owner_id from public.leads where id = $1', [r.id]);
      expect(l!.owner_id).toBeNull();
    });
  });

  it('the ROP gives a lead to an operator of the same room; history records it', async () => {
    await asOwner(db, async (tx) => {
      const r = await inbound(tx, '+998935550202');
      await as(tx, U.rop);
      const [n] = await tx.q<{ n: number }>('select public.assign_leads($1::uuid[], $2) as n', [[r.id], U.operator]);
      expect(n!.n).toBe(1);
      await owner(tx);
      const [l] = await tx.q('select owner_id, room_id from public.leads where id = $1', [r.id]);
      expect(l).toMatchObject({ owner_id: U.operator, room_id: DEMO_ROOM });
      const [e] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'assigned'`,
        [r.id],
      );
      expect(e!.n).toBe(1);
    });
  });

  it('even the admin cannot move a lead to an operator of another room', async () => {
    await asOwner(db, async (tx) => {
      const r = await inbound(tx, '+998935550203');
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('2-xona') returning id`);
      await tx.q('update public.users set room_id = $2 where id = $1', [U.operator2, room!.id]);
      await as(tx, U.admin);
      await expect(
        tx.q('select public.assign_leads($1::uuid[], $2)', [[r.id], U.operator2]),
      ).rejects.toThrow(/OTHER_ROOM/);
    });
  });
});
