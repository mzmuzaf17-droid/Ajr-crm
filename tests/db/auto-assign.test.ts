// Backend plan step 4: automatic assignment inside the room — off by default (manual), round robin or least open leads.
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

let n = 0;
async function newLead(tx: Tx, room: string | null = DEMO_ROOM) {
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164) values ('Taqsim', $1) returning id`,
    [`+99893444${String(++n).padStart(4, '0')}`],
  );
  const [l] = await tx.q<{ id: string; owner_id: string | null }>(
    `insert into public.leads (customer_id, source_id, room_id) values ($1, (select id from public.sources limit 1), $2)
     returning id`,
    [c!.id, room],
  );
  return (await tx.q<{ owner_id: string | null }>('select owner_id from public.leads where id = $1', [l!.id]))[0]!
    .owner_id;
}
const mode = (tx: Tx, m: string) => tx.q('update public.rooms set assign_mode = $1 where id = $2', [m, DEMO_ROOM]);

describe('auto assign', () => {
  it('manual (default): the lead waits for the ROP', async () => {
    await asOwner(db, async (tx) => {
      expect(await newLead(tx)).toBeNull();
    });
  });

  it('round robin: operators of the room take turns; a lead without a room is left alone', async () => {
    await asOwner(db, async (tx) => {
      await mode(tx, 'round_robin');
      const owners = [await newLead(tx), await newLead(tx), await newLead(tx), await newLead(tx)];
      expect(new Set(owners)).toEqual(new Set([U.operator, U.operator2]));
      expect(owners[0]).not.toBe(owners[1]);
      expect(owners[2]).toBe(owners[0]);
      expect(await newLead(tx, null)).toBeNull();
      const [e] = await tx.q<{ kind: string; data: { auto: boolean } }>(
        `select kind, data from public.lead_events where kind = 'assigned' order by id desc limit 1`,
      );
      expect(e).toMatchObject({ kind: 'assigned', data: { auto: true } });
    });
  });

  it('least open: the operator with fewer open leads gets it; an inactive one never', async () => {
    await asOwner(db, async (tx) => {
      await mode(tx, 'least_open');
      await tx.q(`update public.leads set owner_id = $1 where owner_id = $2 and stage not in ('success', 'refused')`, [
        U.operator,
        U.operator2,
      ]);
      expect(await newLead(tx)).toBe(U.operator2);
      await tx.q('update public.users set is_active = false where id = $1', [U.operator2]);
      expect(await newLead(tx)).toBe(U.operator);
    });
  });

  it('admin sets the mode; a wrong one is refused', async () => {
    await asOwner(db, async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
        JSON.stringify({ sub: U.admin }),
      ]);
      await tx.q('select public.admin_save_room($1)', [{ id: DEMO_ROOM, name: '1-xona', assign_mode: 'round_robin' }]);
      const [r] = await tx.q<{ assign_mode: string }>('select assign_mode from public.rooms where id = $1', [
        DEMO_ROOM,
      ]);
      expect(r!.assign_mode).toBe('round_robin');
      await expect(
        tx.q('select public.admin_save_room($1)', [{ id: DEMO_ROOM, name: '1-xona', assign_mode: 'x' }]),
      ).rejects.toThrow(/BAD_MODE/);
    });
  });
});
