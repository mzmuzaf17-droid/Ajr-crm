// Backend plan step 5: SLA limits (first response minutes, callback days) are admin settings.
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

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);
const set = (tx: Tx, key: string, v: number) =>
  tx.q('select public.admin_set_setting($1, $2::jsonb)', [key, String(v)]);
async function lead(tx: Tx, minutesAgo: number) {
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164) values ('Sla', '+99893666' || lpad((floor(random()*10000))::text, 4, '0')) returning id`,
  );
  const [l] = await tx.q<{ id: string }>(
    `insert into public.leads (customer_id, source_id, room_id, created_at)
     values ($1, (select id from public.sources limit 1), $2, now() - make_interval(mins => $3)) returning id`,
    [c!.id, DEMO_ROOM, minutesAgo],
  );
  return l!.id;
}

describe('SLA settings', () => {
  it('defaults are 30 minutes and 3 days', async () => {
    await asOwner(db, async (tx) => {
      expect(await tx.q('select * from public.sla_limits()')).toEqual([{ response_minutes: 30, callback_days: 3 }]);
    });
  });

  it('the admin changes the first-response limit; alerts follow it', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('update public.leads set response_alerted_at = now()');
      await tx.q('update public.tasks set alerted_at = now()');
      await tx.q(`update public.users set telegram_chat_id = '111' where id = $1`, [U.rop]);
      const a = await lead(tx, 15);
      await as(tx, U.admin);
      await set(tx, 'sla_response_minutes', 10);
      await set(tx, 'sla_callback_days', 1);
      expect(await tx.q('select * from public.sla_limits()')).toEqual([{ response_minutes: 10, callback_days: 1 }]);
      await tx.q('reset role');
      const rows = await tx.q<{ lead_id: string }>('select * from app_private.take_alerts()');
      expect(rows.map((r) => r.lead_id)).toEqual([a]);
    });
  });

  it('only whole numbers in range are accepted', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(set(tx, 'sla_response_minutes', 0)).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(set(tx, 'sla_callback_days', 1.5)).rejects.toThrow(/Butun son/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(set(tx, 'sla_response_minutes', 5)).rejects.toThrow();
    });
  });
});
