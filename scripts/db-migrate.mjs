// Applies supabase/migrations/*.sql to DATABASE_URL in order, once each (tracked in app_private.schema_migrations).
// Usage (Airnet / any Postgres): DATABASE_URL=postgres://... node scripts/db-migrate.mjs [--seed]
// --seed loads supabase/seed.sql (FAKE demo data) — never on production.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const sql = postgres(url, { max: 1, onnotice: () => {} });
const dir = path.join(process.cwd(), 'supabase', 'migrations');
try {
  await sql.unsafe(`create schema if not exists app_private;
    create table if not exists app_private.schema_migrations (name text primary key, applied_at timestamptz not null default now())`);
  const done = new Set((await sql`select name from app_private.schema_migrations`).map((r) => r.name));
  for (const name of (await readdir(dir)).filter((n) => n.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    const body = await readFile(path.join(dir, name), 'utf8');
    await sql.begin(async (tx) => {
      await tx.unsafe(body).simple();
      await tx`insert into app_private.schema_migrations (name) values (${name})`;
    });
    console.log('applied', name);
  }
  if (process.argv.includes('--seed')) {
    await sql.unsafe(await readFile(path.join(process.cwd(), 'supabase', 'seed.sql'), 'utf8')).simple();
    console.log('seed loaded (demo data)');
  }
  // Scheduled jobs inside the database when pg_cron is available.
  const [cron] = await sql`select count(*)::int as n from pg_available_extensions where name = 'pg_cron'`;
  if (cron.n > 0) {
    await sql.unsafe(`create extension if not exists pg_cron`);
    await sql.unsafe(`select cron.schedule('ajr-run-jobs', '* * * * *', 'select public.run_jobs()')`);
    console.log('pg_cron: run_jobs every minute');
  } else {
    console.log('pg_cron not available: call POST /api/cron every minute (system cron) with CRON_SECRET');
  }
} finally {
  await sql.end();
}
