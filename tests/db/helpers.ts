import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPgliteDriver, type Driver, type Tx } from '@/lib/db/driver';
import { seedDemo } from '@/lib/db/seed-demo';

export async function freshDb(opts: { demo?: boolean } = {}): Promise<Driver> {
  const driver = await createPgliteDriver({ root: process.cwd() });
  const seed = await readFile(path.join(process.cwd(), 'supabase', 'seed.sql'), 'utf8');
  await driver.tx((tx) => tx.exec(seed));
  if (opts.demo !== false) await seedDemo(driver);
  return driver;
}

/** Run as a user inside a transaction that is rolled back (tests stay independent). */
export async function asUser<T>(db: Driver, uid: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  let result: T | undefined;
  await db
    .tx(async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
      await tx.q('set local role authenticated');
      result = await fn(tx);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
  return result as T;
}

export async function asOwner<T>(db: Driver, fn: (tx: Tx) => Promise<T>): Promise<T> {
  let result: T | undefined;
  await db
    .tx(async (tx) => {
      result = await fn(tx);
      throw new Rollback();
    })
    .catch((e) => {
      if (!(e instanceof Rollback)) throw e;
    });
  return result as T;
}

/** Inside asUser: pretend the lead's last application was 8 days ago (the 1-week repeat rule has passed). */
export async function ageLastApplication(tx: Tx, leadId: string) {
  await tx.q('reset role');
  await tx.q(`update public.leads set last_applied_at = now() - interval '8 days' where id = $1`, [leadId]);
  await tx.q('set local role authenticated');
}

class Rollback extends Error {}
