// Backend plan step 11: API keys — a key acts as one user (RLS applies); only its hash is kept.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);
const HASH = 'a'.repeat(64);
const create = (tx: Tx, user: string, hash = HASH) =>
  tx.q<{ id: string }>('select public.admin_create_api_key($1, $2, $3) as id', [user, '1C ulanish', hash]);
const who = async (tx: Tx, hash = HASH) =>
  (await tx.q<{ u: string | null }>('select app_private.api_key_user($1) as u', [hash]))[0]!.u;

describe('api keys', () => {
  it('the admin creates a key for a user; the lookup finds that user and marks it used', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const [k] = await create(tx, U.operator);
      const [row] = await tx.q<Record<string, unknown>>('select * from public.admin_api_keys()');
      expect(row).toMatchObject({ id: k!.id, name: '1C ulanish', user_id: U.operator, last_used_at: null });
      expect(row).not.toHaveProperty('key_hash');
      await tx.q('reset role');
      expect(await who(tx)).toBe(U.operator);
      expect(await who(tx, 'b'.repeat(64))).toBeNull();
      await as(tx, U.admin);
      expect(
        (await tx.q<{ last_used_at: string | null }>('select last_used_at from public.admin_api_keys()'))[0]!
          .last_used_at,
      ).not.toBeNull();
    });
  });

  it('a revoked key or an inactive user does not work', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const [k] = await create(tx, U.operator);
      await tx.q('select public.admin_revoke_api_key($1)', [k!.id]);
      await tx.q('reset role');
      expect(await who(tx)).toBeNull();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await create(tx, U.operator2);
      await tx.q('reset role');
      await tx.q('update public.users set is_active = false where id = $1', [U.operator2]);
      expect(await who(tx)).toBeNull();
    });
  });

  it('only the admin manages keys; the hash table is closed', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.rop);
      await expect(create(tx, U.rop)).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(tx.q('select * from app_private.api_keys')).rejects.toThrow();
      await expect(tx.q(`select app_private.api_key_user($1)`, [HASH])).rejects.toThrow();
    });
  });
});
