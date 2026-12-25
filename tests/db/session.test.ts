import { afterAll, describe, expect, it } from 'vitest';
import { asService, asUser, getDb } from '@/lib/db';
import { DEMO_USERS } from '@/lib/db/seed-demo';

/** 18.1: JIT compiles a query before running it. On our short queries that cost ~250 ms and gained nothing. */
describe('a request of a signed-in person', () => {
  afterAll(async () => {
    await (await getDb()).close();
  });

  it('runs without JIT and leaves the shared connection as it was', async () => {
    const jit = (tx: { q: <T>(sql: string) => Promise<T[]> }) =>
      tx.q<{ v: string }>(`select current_setting('jit') as v`).then((r) => r[0]!.v);
    await asService((tx) => tx.q(`select set_config('jit', 'on', false)`));
    expect(await asUser(DEMO_USERS.operator, jit)).toBe('off');
    expect(await asService(jit)).toBe('on');
  });
});
