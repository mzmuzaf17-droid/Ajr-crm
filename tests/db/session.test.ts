import { afterAll, describe, expect, it } from 'vitest';
import { asService, asUser, getDb } from '@/lib/db';
import { DEMO_USERS } from '@/lib/db/seed-demo';

/** 18.1: JIT compiles a query before running it. On our short queries that cost ~250 ms and gained nothing. */
afterAll(async () => {
  await (await getDb()).close();
});

describe('a request of a signed-in person', () => {
  it('runs without JIT and leaves the shared connection as it was', async () => {
    const jit = (tx: { q: <T>(sql: string) => Promise<T[]> }) =>
      tx.q<{ v: string }>(`select current_setting('jit') as v`).then((r) => r[0]!.v);
    await asService((tx) => tx.q(`select set_config('jit', 'on', false)`));
    expect(await asUser(DEMO_USERS.operator, jit)).toBe('off');
    expect(await asService(jit)).toBe('on');
  });
});

/** A password change (by the person or the admin) ends the sessions opened before it, on every computer. */
describe('a session after a password change', () => {
  const me = (issued: number) =>
    asUser(DEMO_USERS.operator, (tx) =>
      tx.q<{ me: { id: string } | null }>('select public.session_me($1) as me', [issued]).then((r) => r[0]!.me),
    );
  const changedAt = () =>
    asService((tx) =>
      tx.q<{ at: number }>(
        `select extract(epoch from updated_at)::float8 as at from app_private.credentials where user_id = $1`,
        [DEMO_USERS.operator],
      ),
    ).then((r) => r[0]!.at);

  it('keeps a session opened after the last change and ends one opened before it', async () => {
    await asService((tx) =>
      tx.q(`update app_private.credentials set updated_at = now() - interval '1 hour' where user_id = $1`, [
        DEMO_USERS.operator,
      ]),
    );
    const before = Math.floor(Date.now() / 1000) - 60;
    expect((await me(before))?.id).toBe(DEMO_USERS.operator);
    await asService((tx) => tx.q(`select app_private.set_password($1, 'x')`, [DEMO_USERS.operator]));
    expect(await me(before)).toBeNull();
    // A token signed right after the change (same second) still works.
    expect((await me(Math.floor(await changedAt())))?.id).toBe(DEMO_USERS.operator);
  });

  it('ends the sessions when the admin gives a new password', async () => {
    const issued = Math.floor(Date.now() / 1000) + 5;
    expect((await me(issued))?.id).toBe(DEMO_USERS.operator);
    await asService((tx) =>
      tx.q(
        `update app_private.credentials set updated_at = to_timestamp($2) + interval '1 second' where user_id = $1`,
        [DEMO_USERS.operator, issued],
      ),
    );
    expect(await me(issued)).toBeNull();
  });
});
