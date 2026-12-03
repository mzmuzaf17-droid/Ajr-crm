// Preview never writes to a linked database. Production may apply only
// this release's verified, non-destructive upgrade. Do not seed from builds.
import { spawnSync } from 'node:child_process';

const run = (args) => {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: process.env });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (process.env.VERCEL_ENV === 'production') {
  run(['scripts/db-release-20261203.mjs']);
} else if (process.env.VERCEL_ENV === 'preview' || !process.env.DATABASE_URL) {
  run(['--experimental-strip-types', 'scripts/demo-snapshot.mts']);
} else {
  console.log('prebuild: database writes skipped outside Vercel Production');
}
