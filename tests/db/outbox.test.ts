// Backend plan step 1: outbox — background jobs stored in Postgres, taken with a lease, retried with backoff.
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

type Job = { id: number; kind: string; payload: { n?: number }; attempts: number; run_at: string };
const add = async (tx: Tx, n: number, runAt = 'now()') =>
  Number((await tx.q<{ id: string }>(`select app_private.outbox_add('test', $1, ${runAt}) as id`, [{ n }]))[0]!.id);
const take = (tx: Tx, limit = 20) => tx.q<Job>('select * from app_private.outbox_take($1)', [limit]);
const row = async (tx: Tx, id: number) =>
  (
    await tx.q<{ attempts: number; done: boolean; failed: boolean; wait_min: number; last_error: string | null }>(
      `select attempts, done_at is not null as done, failed_at is not null as failed,
         round(extract(epoch from run_at - now()) / 60)::int as wait_min, last_error
       from app_private.outbox where id = $1`,
      [id],
    )
  )[0]!;
const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);

describe('outbox', () => {
  it('a due job is taken once (leased), then marked done', async () => {
    await asOwner(db, async (tx) => {
      const id = await add(tx, 1);
      await add(tx, 2, "now() + interval '1 hour'");
      const jobs = await take(tx);
      expect(jobs.map((j) => j.payload.n)).toEqual([1]);
      expect(jobs[0]!.attempts).toBe(1);
      // Leased: a second worker does not get it.
      expect(await take(tx)).toEqual([]);
      await tx.q('select app_private.outbox_done($1)', [id]);
      expect(await row(tx, id)).toMatchObject({ done: true });
    });
  });

  it('a failure waits longer each time and stops after 5 attempts', async () => {
    await asOwner(db, async (tx) => {
      const id = await add(tx, 3);
      const waits: number[] = [];
      for (let i = 0; i < 4; i++) {
        await tx.q(`update app_private.outbox set run_at = now() where id = $1`, [id]);
        await take(tx);
        await tx.q('select app_private.outbox_fail($1, $2)', [id, 'Telegram 502']);
        waits.push((await row(tx, id)).wait_min);
      }
      expect(waits).toEqual([1, 5, 30, 120]);
      await tx.q(`update app_private.outbox set run_at = now() where id = $1`, [id]);
      await take(tx);
      await tx.q('select app_private.outbox_fail($1, $2)', [id, 'Telegram 502']);
      expect(await row(tx, id)).toMatchObject({ attempts: 5, failed: true, done: false, last_error: 'Telegram 502' });
      await tx.q(`update app_private.outbox set run_at = now() where id = $1`, [id]);
      expect((await take(tx)).map((j) => j.id)).not.toContain(id);
    });
  });

  it('alerts go to the outbox once each', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('update public.leads set response_alerted_at = now()');
      await tx.q('update public.tasks set alerted_at = now()');
      await tx.q(`update public.users set telegram_chat_id = '111' where id = $1`, [U.rop]);
      await tx.q(`update public.leads set response_alerted_at = null, first_call_at = null, stage = 'new', pipeline = 'lidlar',
        created_at = now() - interval '40 minutes' where id = (select id from public.leads where room_id is not null limit 1)`);
      const [a] = await tx.q<{ n: number }>('select app_private.enqueue_alerts() as n');
      expect(a!.n).toBeGreaterThan(0);
      const [b] = await tx.q<{ n: number }>('select app_private.enqueue_alerts() as n');
      expect(b!.n).toBe(0);
      const jobs = await take(tx);
      expect(jobs.filter((j) => j.kind === 'telegram.alert').length).toBe(a!.n);
    });
  });

  it('admin sees the jobs and retries a failed one; others cannot', async () => {
    await asOwner(db, async (tx) => {
      const id = await add(tx, 4);
      await tx.q(`update app_private.outbox set attempts = 5, failed_at = now(), last_error = 'x' where id = $1`, [id]);
      await as(tx, U.admin);
      const list = await tx.q<{ id: string; kind: string; failed_at: string | null }>(
        'select * from public.outbox_list()',
      );
      expect(list.find((r) => Number(r.id) === id)?.failed_at).toBeTruthy();
      await tx.q('select public.outbox_retry($1)', [id]);
      await tx.q(`select set_config('role', 'postgres', true)`);
      expect(await row(tx, id)).toMatchObject({ attempts: 0, failed: false, wait_min: 0 });
    });
    for (const uid of [U.operator, U.rop]) {
      await asOwner(db, async (tx) => {
        await as(tx, uid);
        await expect(tx.q('select * from public.outbox_list()')).rejects.toThrow(/FORBIDDEN/);
      });
    }
  });
});
