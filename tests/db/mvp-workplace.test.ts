// MVP step 7 (docs/loyiha.md 17): operator workplace — refusal reasons from the list, "Keyinroq oladi" date, "Muvaffaqiyatli" only via the order.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { parseFilter, reasonCounts, where } from '@/features/leads/queries';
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
const owner = (tx: Tx) => tx.q(`select set_config('role', 'postgres', true)`);
let n = 0;
const create = async (tx: Tx) =>
  (
    await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
      { full_name: 'Ish Joyi', phone: `+99893666${String(++n).padStart(4, '0')}` },
    ])
  )[0]!.r.id;
const reasonId = async (tx: Tx, name: string) =>
  (await tx.q<{ id: string }>('select id from public.loss_reasons where name = $1', [name]))[0]!.id;
const stage = (tx: Tx, id: string, s: string, p: object) =>
  tx.q('select public.change_stage($1, $2::public.lead_stage, $3)', [id, s, p]);
const lead = async (tx: Tx, id: string) =>
  (
    await tx.q<{
      stage: string;
      lost_reason: string | null;
      loss_reason_name: string | null;
      buy_later_on: string | null;
    }>(
      `select v.stage::text, v.lost_reason::text, v.loss_reason_name, l.buy_later_on::text
       from public.v_leads v join public.leads l on l.id = v.id where v.id = $1`,
      [id],
    )
  )[0]!;

describe('refusal reason from the list', () => {
  it('stores the chosen reason; the old code follows it', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      await stage(tx, id, 'refused', { reason_id: await reasonId(tx, 'Ishonmadi') });
      expect(await lead(tx, id)).toMatchObject({
        stage: 'refused',
        lost_reason: 'distrust',
        loss_reason_name: 'Ishonmadi',
      });
    });
  });

  it('a reason without a code ("Javob bermadi") needs no note', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      await stage(tx, id, 'refused', { reason_id: await reasonId(tx, 'Javob bermadi') });
      expect(await lead(tx, id)).toMatchObject({ lost_reason: 'other', loss_reason_name: 'Javob bermadi' });
    });
  });

  it('"Boshqa" needs a note', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      await expect(stage(tx, id, 'refused', { reason_id: await reasonId(tx, 'Boshqa') })).rejects.toThrow(
        /NOTE_REQUIRED/,
      );
    });
  });

  it('an inactive reason is refused', async () => {
    await asOwner(db, async (tx) => {
      const r = await reasonId(tx, 'Kerak emas');
      await tx.q('update public.loss_reasons set is_active = false where id = $1', [r]);
      await as(tx, U.operator);
      const id = await create(tx);
      await expect(stage(tx, id, 'refused', { reason_id: r })).rejects.toThrow(/REASON_REQUIRED/);
    });
  });

  it('the old reason code still works and finds its list entry', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      await stage(tx, id, 'refused', { reason: 'expensive' });
      expect(await lead(tx, id)).toMatchObject({ lost_reason: 'expensive', loss_reason_name: 'Qimmat' });
    });
  });
});

describe('"Keyinroq oladi" and "Muvaffaqiyatli"', () => {
  it('"Keyinroq oladi" keeps the Tashkent date the customer will buy', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      // 2030-01-04 20:30 UTC = 2030-01-05 01:30 in Tashkent
      await stage(tx, id, 'almost', { due_at: '2030-01-04T20:30:00Z' });
      expect((await lead(tx, id)).buy_later_on).toBe('2030-01-05');
      await stage(tx, id, 'callback', { due_at: '2030-01-06T10:00:00Z' });
      expect((await lead(tx, id)).buy_later_on).toBeNull();
    });
  });

  it('nobody moves a lead to "Muvaffaqiyatli" by hand', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const id = await create(tx);
      await expect(stage(tx, id, 'success', {})).rejects.toThrow(/BAD_STAGE/);
    });
  });

  it('there is no "Spam" stage any more', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const id = await create(tx);
      await expect(stage(tx, id, 'invalid', { reason: 'wrong_number' })).rejects.toThrow(/BAD_STAGE/);
    });
  });

  it('nor out of it', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const id = await create(tx);
      await owner(tx);
      await tx.q(`update public.leads set stage = 'success', closed_at = now() where id = $1`, [id]);
      await as(tx, U.admin);
      await expect(stage(tx, id, 'callback', { due_at: '2030-01-06T10:00:00Z' })).rejects.toThrow(/BAD_STAGE/);
    });
  });
});

describe('Sabablar filter', () => {
  it('groups closed leads by the admin list name; the filter count matches the chip', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const rows = await reasonCounts(tx, {});
      const named = rows.find((r) => r.name)!;
      expect(named.reason).toMatch(/^[0-9a-f-]{36}$/);
      const f = parseFilter({ sabab: named.reason });
      const params: unknown[] = [];
      const [c] = await tx.q<{ n: number }>(
        `select count(*)::int as n from public.v_leads ${where(f, params)}`,
        params,
      );
      expect(c!.n).toBe(named.n);
      expect(parseFilter({ sabab: 'x; drop' }).reason).toBeUndefined();
    });
  });
});
