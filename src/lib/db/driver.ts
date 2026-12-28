import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * One SQL interface for three hosts (D-34):
 * - DATABASE_URL set  -> real Postgres (Supabase Cloud for tests, self-hosted on Airnet in production);
 * - no DATABASE_URL   -> in-process PGlite with demo data (Vercel demo, local dev, tests).
 * Business rules live in SQL, so both paths run the same migrations and functions.
 */
export interface Tx {
  q<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
  /** Several statements, no parameters (migrations, seed). */
  exec(text: string): Promise<void>;
}

export interface Driver {
  kind: 'pglite' | 'postgres';
  /** PGlite only: gzipped data directory (demo snapshot built once, loaded by every instance). */
  dump?: () => Promise<Blob>;
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const INT8 = 20;
const NUMERIC = 1700;

export async function migrationFiles(root = process.cwd()): Promise<{ name: string; sql: string }[]> {
  const dir = path.join(root, 'supabase', 'migrations');
  const names = (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort();
  return Promise.all(names.map(async (name) => ({ name, sql: await readFile(path.join(dir, name), 'utf8') })));
}

export async function createPgliteDriver(options: { root?: string; migrate?: boolean; loadDataDir?: Blob } = {}): Promise<Driver> {
  const { PGlite, types } = await import('@electric-sql/pglite');
  const db = new PGlite({
    loadDataDir: options.loadDataDir,
    parsers: {
      [INT8]: (v: string) => Number(v),
      [NUMERIC]: (v: string) => Number(v),
      [types.TIMESTAMPTZ]: (v: string) => new Date(v),
    },
  });
  if (options.migrate !== false && !options.loadDataDir) {
    for (const m of await migrationFiles(options.root)) {
      try {
        await db.exec(m.sql);
      } catch (e) {
        throw new Error(`Migration ${m.name} failed: ${(e as Error).message}`);
      }
    }
  }
  return {
    kind: 'pglite',
    tx: (fn) =>
      db.transaction(async (t) =>
        fn({
          q: async <T>(text: string, params?: unknown[]) => (await t.query(text, params)).rows as T[],
          exec: async (text: string) => {
            await t.exec(text);
          },
        }),
      ),
    close: () => db.close(),
    dump: () => db.dumpDataDir('gzip'),
  };
}

export async function createPostgresDriver(url: string): Promise<Driver> {
  const { default: postgres } = await import('postgres');
  const sql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // Vercel functions sleep between requests, so a connection is let go soon there. On our own server a connection that
    // stays open keeps Postgres's warm caches: a page after a 20 s pause took 1.5-2x longer on a freshly opened one.
    idle_timeout: process.env.VERCEL ? 20 : Number(process.env.DATABASE_IDLE_SECONDS ?? 900),
    prepare: false,
    types: {
      bigint: { to: INT8, from: [INT8], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
      numeric: { to: NUMERIC, from: [NUMERIC], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  });
  return {
    kind: 'postgres',
    tx: async (fn) =>
      (await sql.begin(async (t) =>
        fn({
          q: async <T>(text: string, params?: unknown[]) =>
            (await t.unsafe(text, (params ?? []) as never[])) as unknown as T[],
          exec: async (text: string) => {
            await t.unsafe(text).simple();
          },
        }),
      )) as never,
    close: () => sql.end(),
  };
}
