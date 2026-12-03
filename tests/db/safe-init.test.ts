import { afterEach, describe, expect, it } from 'vitest';
import { createPgliteDriver, migrationFiles, type Driver } from '@/lib/db/driver';

const guard = (await migrationFiles()).find(({ name }) => name === '20261201000000_v2_reset.sql')!;
let driver: Driver;

afterEach(async () => {
  await driver?.close();
});

describe('v2 initial migration safety', () => {
  it('allows an empty database with only the migration ledger', async () => {
    driver = await createPgliteDriver({ migrate: false });
    await driver.tx((tx) =>
      tx.exec('create schema app_private; create table app_private.schema_migrations(name text primary key)'),
    );
    await expect(driver.tx((tx) => tx.exec(guard.sql))).resolves.toBeUndefined();
  });

  it('refuses a database with old or unrelated data and keeps the rows', async () => {
    driver = await createPgliteDriver({ migrate: false });
    await driver.tx((tx) =>
      tx.exec(`create table public.leads (name text); insert into public.leads values ('keep me');
              create table public.other_app (id int); insert into public.other_app values (7)`),
    );
    await expect(driver.tx((tx) => tx.exec(guard.sql))).rejects.toThrow(/empty, dedicated database/);
    expect(await driver.tx((tx) => tx.q('select name from public.leads'))).toEqual([{ name: 'keep me' }]);
    expect(await driver.tx((tx) => tx.q('select id from public.other_app'))).toEqual([{ id: 7 }]);
  });
});
