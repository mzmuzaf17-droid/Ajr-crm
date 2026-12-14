// MVP step 8 (docs/loyiha.md 17): 30-minute first response and 3-day callback alerts.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

type Alert = { kind: string; lead_id: string; chat_id: string; operator_name: string | null; room_name: string | null };
const take = (tx: Tx) => tx.q<Alert>('select * from app_private.take_alerts() order by kind, chat_id');
/** Old demo data is "already sent"; ROP and admin have Telegram. */
async function setup(tx: Tx) {
  await tx.q('update public.leads set response_alerted_at = now()');
  await tx.q('update public.tasks set alerted_at = now()');
  await tx.q(`update public.users set telegram_chat_id = '111' where id = $1`, [U.rop]);
  await tx.q(`update public.users set telegram_chat_id = '999' where id = $1`, [U.admin]);
}
async function lead(tx: Tx, room: string | null, minutesAgo: number) {
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164) values ('Ogoh', '+99893777' || lpad((floor(random()*10000))::text, 4, '0')) returning id`,
  );
  const [l] = await tx.q<{ id: string }>(
    `insert into public.leads (customer_id, source_id, room_id, created_at)
     values ($1, (select id from public.sources limit 1), $2, now() - make_interval(mins => $3)) returning id`,
    [c!.id, room, minutesAgo],
  );
  return l!.id;
}

describe('30-minute first response', () => {
  it('a new lead with no call after 30 minutes goes once to the room ROP', async () => {
    await asOwner(db, async (tx) => {
      await setup(tx);
      const late = await lead(tx, DEMO_ROOM, 31);
      await lead(tx, DEMO_ROOM, 10);
      const called = await lead(tx, DEMO_ROOM, 40);
      await tx.q('update public.leads set first_call_at = now() where id = $1', [called]);
      expect(await take(tx)).toEqual([
        expect.objectContaining({ kind: 'response', lead_id: late, chat_id: '111', room_name: '1-xona' }),
      ]);
      expect(await take(tx)).toEqual([]);
    });
  });

  it('a room without a ROP: the admin hears it', async () => {
    await asOwner(db, async (tx) => {
      await setup(tx);
      const late = await lead(tx, null, 45);
      expect(await take(tx)).toEqual([expect.objectContaining({ kind: 'response', lead_id: late, chat_id: '999' })]);
    });
  });
});

describe('3-day callback', () => {
  it('a call task 3 days past its time and not done goes to the ROP', async () => {
    await asOwner(db, async (tx) => {
      await setup(tx);
      const a = await lead(tx, DEMO_ROOM, 0);
      const b = await lead(tx, DEMO_ROOM, 0);
      await tx.q('update public.leads set first_call_at = now(), owner_id = $1 where id in ($2, $3)', [U.operator, a, b]);
      await tx.q(
        `insert into public.tasks (lead_id, kind, due_at, assignee_id) values
           ($1, 'callback', now() - interval '4 days', $3), ($2, 'callback', now() - interval '2 days', $3)`,
        [a, b, U.operator],
      );
      const rows = await take(tx);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ kind: 'callback', lead_id: a, chat_id: '111' });
      expect(rows[0]!.operator_name).toBeTruthy();
      expect(await take(tx)).toEqual([]);
    });
  });
});

describe('who can do what', () => {
  it('users cannot take alerts; only the admin sets a Telegram chat id', async () => {
    await asUser(db, U.rop, async (tx) => {
      await expect(take(tx)).rejects.toThrow(/permission denied/);
    });
    await asUser(db, U.operator, async (tx) => {
      await expect(tx.q(`select public.admin_set_telegram($1, '123')`, [U.operator])).rejects.toThrow(/FORBIDDEN/);
    });
    await asUser(db, U.admin, async (tx) => {
      await expect(tx.q(`select public.admin_set_telegram($1, 'abc')`, [U.rop])).rejects.toThrow(/BAD_CHAT/);
    });
    await asUser(db, U.admin, async (tx) => {
      await tx.q(`select public.admin_set_telegram($1, '-100123')`, [U.rop]);
      const [r] = await tx.q<{ c: string }>('select telegram_chat_id as c from public.users where id = $1', [U.rop]);
      expect(r!.c).toBe('-100123');
    });
  });
});
