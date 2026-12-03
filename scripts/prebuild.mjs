// Before `next build`:
// - no DATABASE_URL  -> build the in-process demo snapshot (PGlite, fake data);
// - Vercel Production with DATABASE_URL -> apply migrations and optional demo seed.
// - Vercel Preview with DATABASE_URL -> never write to a possibly shared database at build time.
// Production on the Uzbekistan server runs migrations by hand (docs/deploy.md), never from a build.
import { spawnSync } from 'node:child_process';

const run = (args) => {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!process.env.DATABASE_URL) {
  run(['--experimental-strip-types', 'scripts/demo-snapshot.mts']);
} else if (process.env.VERCEL_ENV === 'production') {
  run(['scripts/db-migrate.mjs']);
  if (process.env.DEMO_SEED === '1') run(['--experimental-strip-types', 'scripts/db-seed-demo.mts']);
} else {
  console.log('prebuild: database writes skipped outside Vercel Production');
}
