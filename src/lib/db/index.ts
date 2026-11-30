import 'server-only';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { createPgliteDriver, createPostgresDriver, type Driver, type Tx } from './driver';
import { seedDemo } from './seed-demo';

export type { Tx } from './driver';

declare global {
  var __ajrDb: Promise<Driver> | undefined;
  var __ajrJobsAt: number | undefined;
}

export const isDemo = !process.env.DATABASE_URL;

async function init(): Promise<Driver> {
  if (process.env.DATABASE_URL) {
    return createPostgresDriver(process.env.DATABASE_URL);
  }
  // Demo: load the snapshot built at build time (same ids on every instance, fast cold start)…
  const snapshot = path.join(process.cwd(), '.demo', 'pglite.tar.gz');
  if (existsSync(snapshot)) {
    const driver = await createPgliteDriver({ loadDataDir: new Blob([await readFile(snapshot)]) });
    const meta = JSON.parse(await readFile(path.join(process.cwd(), '.demo', 'meta.json'), 'utf8')) as { builtAt: string };
    await driver.tx((tx) => tx.q('select app_private.demo_shift_time($1::interval)', [`${Date.now() - Date.parse(meta.builtAt)} milliseconds`]));
    return driver;
  }
  // …or build it now (local dev, tests).
  const driver = await createPgliteDriver();
  const seed = await readFile(path.join(process.cwd(), 'supabase', 'seed.sql'), 'utf8');
  await driver.tx((tx) => tx.exec(seed));
  await seedDemo(driver);
  return driver;
}

export function getDb(): Promise<Driver> {
  if (!globalThis.__ajrDb) {
    globalThis.__ajrDb = init().catch((e) => {
      globalThis.__ajrDb = undefined;
      throw e;
    });
  }
  return globalThis.__ajrDb;
}

/** Runs as the signed-in user: role `authenticated` + JWT claims, so RLS and auth.uid() apply. */
export async function asUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  void runJobsLazily(db);
  return db.tx(async (tx) => {
    await tx.q(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: 'authenticated' }),
    ]);
    await tx.q('set local role authenticated');
    return fn(tx);
  });
}

/** Server-only privileged work (webhook intake, login lookup, jobs). Never call with user input unchecked. */
export async function asService<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.tx(fn);
}

/** Scheduled jobs fallback: pg_cron runs them on real hosts; here at most once a minute per instance. */
async function runJobsLazily(db: Driver) {
  const now = Date.now();
  if (globalThis.__ajrJobsAt && now - globalThis.__ajrJobsAt < 60_000) return;
  globalThis.__ajrJobsAt = now;
  try {
    await db.tx((tx) => tx.q('select public.run_jobs()'));
  } catch (e) {
    console.error('run_jobs failed', e);
  }
}

export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const CODE_RE = /^([A-Z_]+): (.+)$/s;

/** Maps a database error raised as 'CODE: matn' to an AppError with an Uzbek message. */
export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e;
  const msg = e instanceof Error ? e.message : String(e);
  const m = CODE_RE.exec(msg);
  if (m) return new AppError(m[1]!, m[2]!);
  if (/unique/i.test(msg) && /phone/i.test(msg)) return new AppError('DUPLICATE', 'Bu telefon raqami allaqachon bor');
  console.error(e);
  return new AppError('INTERNAL', 'Xatolik yuz berdi. Qayta urinib ko‘ring');
}
