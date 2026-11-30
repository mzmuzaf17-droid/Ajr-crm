// Builds the demo database once (migrations + fake seed) and saves it as a PGlite snapshot in .demo/.
// Every serverless instance then loads the same data (same ids) instead of seeding its own copy.
// Run: node --experimental-strip-types scripts/demo-snapshot.mts  (part of `npm run build`).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createPgliteDriver } from '../src/lib/db/driver.ts';
import { seedDemo } from '../src/lib/db/seed-demo.ts';

const t = Date.now();
const driver = await createPgliteDriver();
await driver.tx(async (tx) => tx.exec(await readFile(path.join('supabase', 'seed.sql'), 'utf8')));
await seedDemo(driver);
const blob = await driver.dump!();
await mkdir('.demo', { recursive: true });
await writeFile(path.join('.demo', 'pglite.tar.gz'), Buffer.from(await blob.arrayBuffer()));
await writeFile(path.join('.demo', 'meta.json'), JSON.stringify({ builtAt: new Date().toISOString() }));
await driver.close();
console.log(`demo snapshot: ${(blob.size / 1024).toFixed(0)} KB in ${Date.now() - t} ms`);
