// Before `next build`:
// - no DATABASE_URL  -> build the in-process demo snapshot (PGlite, fake data);
// - DATABASE_URL set -> builds do not write to the database.
// Run migrations deliberately against the chosen environment (docs/deploy.md).
import { spawnSync } from 'node:child_process';

const run = (args) => {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (!process.env.DATABASE_URL) {
  run(['--experimental-strip-types', 'scripts/demo-snapshot.mts']);
} else {
  console.log('prebuild: database writes disabled; run migrations separately for releases that need them');
}
