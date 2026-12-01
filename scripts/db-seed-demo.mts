// Loads the FAKE demo data into DATABASE_URL, only when the database has no users yet.
// For the Vercel demo / test databases only — never production (real staff are created with create-user.mjs).
// Run: DATABASE_URL=... node --experimental-strip-types scripts/db-seed-demo.mts
import { createPostgresDriver } from '../src/lib/db/driver.ts';
import { seedDemo, topUpDemo } from '../src/lib/db/seed-demo.ts';

const url = process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL is not set');
  process.exit(1);
}
const driver = await createPostgresDriver(url);
try {
  const [r] = await driver.tx((tx) => tx.q<{ n: number }>('select count(*)::int as n from public.users'));
  if (r!.n > 0) {
    const added = await driver.tx((tx) => topUpDemo(tx));
    console.log(
      added ? 'demo top-up: ROP and second operator added (fake data)' : 'demo seed skipped: users already exist',
    );
  } else {
    await seedDemo(driver);
    console.log('demo seed loaded (fake data)');
  }
} finally {
  await driver.close();
}
