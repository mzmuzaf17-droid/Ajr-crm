// Backend plan step 3: how long leads stay in each stage (from the stage history).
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
type Row = { stage: string; stints: number; avg_hours: number; median_hours: number };
const times = (tx: Tx) =>
  tx.q<Row>(
    `select * from public.stage_times((now() at time zone 'Asia/Tashkent')::date - 30, (now() at time zone 'Asia/Tashkent')::date)`,
  );

/** A lead created 10 h ago by `owner`: new 2 h → no_answer 3 h → consulting (still there). */
async function story(tx: Tx, owner: string) {
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164) values ('Vaqt', '+99893555' || lpad((floor(random()*10000))::text, 4, '0')) returning id`,
  );
  const [l] = await tx.q<{ id: string }>(
    `insert into public.leads (customer_id, source_id, owner_id, stage, created_at)
     values ($1, (select id from public.sources limit 1), $2, 'consulting', now() - interval '10 hours') returning id`,
    [c!.id, owner],
  );
  await tx.q(
    `insert into public.lead_events (lead_id, kind, from_stage, to_stage, created_at) values
       ($1, 'stage', 'new', 'no_answer', now() - interval '8 hours'),
       ($1, 'stage', 'no_answer', 'consulting', now() - interval '5 hours')`,
    [l!.id],
  );
}

describe('stage_times', () => {
  it('counts finished stays only, in hours, per stage', async () => {
    await asOwner(db, async (tx) => {
      // Only this story in the window.
      await tx.q(`update public.leads set created_at = now() - interval '400 days'`);
      await tx.q(`update public.lead_events set created_at = now() - interval '400 days'`);
      await story(tx, U.operator);
      await as(tx, U.admin);
      const rows = await times(tx);
      expect(rows.find((r) => r.stage === 'new')).toMatchObject({ stints: 1, avg_hours: 2, median_hours: 2 });
      expect(rows.find((r) => r.stage === 'no_answer')).toMatchObject({ stints: 1, avg_hours: 3 });
      // Still in "consulting": not a finished stay.
      expect(rows.find((r) => r.stage === 'consulting')).toBeUndefined();
    });
  });

  it('an operator sees only their own leads', async () => {
    await asOwner(db, async (tx) => {
      await tx.q(`update public.leads set created_at = now() - interval '400 days'`);
      await tx.q(`update public.lead_events set created_at = now() - interval '400 days'`);
      await story(tx, U.operator2);
      await as(tx, U.operator);
      expect(await times(tx)).toEqual([]);
      await as(tx, U.operator2);
      expect((await times(tx)).length).toBe(2);
    });
  });
});
