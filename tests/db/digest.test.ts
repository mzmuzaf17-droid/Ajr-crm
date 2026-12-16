// Backend plan step 12: a morning Telegram digest — numbers only, never a customer name or phone.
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

type Digest = {
  chat_id: string;
  kind: string;
  tasks_today?: number;
  tasks_overdue?: number;
  leads?: number;
  orders?: number;
};
const at = (local: string) => `(timestamp '${local}' at time zone 'Asia/Tashkent')`;
const run = async (tx: Tx, local: string) =>
  (await tx.q<{ n: number }>(`select app_private.enqueue_digests(${at(local)}) as n`))[0]!.n;
const jobs = (tx: Tx) =>
  tx.q<{ payload: Digest }>(`select payload from app_private.outbox where kind = 'telegram.digest' order by id`);

async function setup(tx: Tx) {
  await tx.q(`update public.users set telegram_chat_id = '101' where id = $1`, [U.operator]);
  await tx.q(`update public.users set telegram_chat_id = '303' where id = $1`, [U.rop]);
}

describe('morning digest', () => {
  it('not before 09:00; once a day per user; operator gets tasks, ROP gets yesterday of the room', async () => {
    await asOwner(db, async (tx) => {
      await setup(tx);
      expect(await run(tx, '2026-12-17 08:30')).toBe(0);
      expect(await run(tx, '2026-12-17 09:05')).toBe(2);
      expect(await run(tx, '2026-12-17 12:00')).toBe(0);
      const rows = (await jobs(tx)).map((j) => j.payload);
      expect(rows.find((r) => r.chat_id === '101')).toMatchObject({
        kind: 'operator',
        tasks_today: expect.any(Number),
        tasks_overdue: expect.any(Number),
      });
      expect(rows.find((r) => r.chat_id === '303')).toMatchObject({
        kind: 'rop',
        leads: expect.any(Number),
        orders: expect.any(Number),
      });
      expect(await run(tx, '2026-12-18 09:00')).toBe(2);
    });
  });

  it('the payload holds no customer data', async () => {
    await asOwner(db, async (tx) => {
      await setup(tx);
      await run(tx, '2026-12-17 10:00');
      const text = JSON.stringify(await jobs(tx));
      const customers = await tx.q<{ full_name: string; phone_e164: string }>(
        `select c.full_name, c.phone_e164 from public.customers c join public.leads l on l.customer_id = c.id where l.room_id = $1`,
        [DEMO_ROOM],
      );
      for (const c of customers) {
        expect(text).not.toContain(c.phone_e164);
        expect(text).not.toContain(c.full_name);
      }
    });
  });
});
