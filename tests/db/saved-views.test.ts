// Backend plan step 6: saved views — a user names the current filter of a list and opens it later.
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
const save = (tx: Tx, name: string, query = 'etap=new') =>
  tx.q<{ id: string }>('select public.save_view($1, $2, $3) as id', ['/lidlar', name, query]);
const list = (tx: Tx) =>
  tx.q<{ name: string; query: string }>(
    `select name, query from public.saved_views where path = '/lidlar' order by name`,
  );

describe('saved views', () => {
  it('each user sees only their own views; the same name overwrites', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await save(tx, 'Yangilar');
      await save(tx, 'Yangilar', 'etap=new&manba=x');
      await save(tx, 'Bugun', 'navbat=today');
      expect(await list(tx)).toEqual([
        { name: 'Bugun', query: 'navbat=today' },
        { name: 'Yangilar', query: 'etap=new&manba=x' },
      ]);
      await as(tx, U.operator2);
      expect(await list(tx)).toEqual([]);
    });
  });

  it('only the owner deletes a view', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const [v] = await save(tx, 'Meniki');
      await as(tx, U.operator2);
      await tx.q('select public.delete_view($1)', [v!.id]);
      await as(tx, U.operator);
      expect(await list(tx)).toHaveLength(1);
      await tx.q('select public.delete_view($1)', [v!.id]);
      expect(await list(tx)).toEqual([]);
    });
  });

  it('bad input is refused; the table is not writable directly', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(save(tx, '  ')).rejects.toThrow(/Nom/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(tx.q('select public.save_view($1, $2, $3)', ['https://x', 'A', ''])).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      await expect(
        tx.q(`insert into public.saved_views (user_id, path, name, query) values ($1, '/lidlar', 'x', '')`, [
          U.operator,
        ]),
      ).rejects.toThrow();
    });
  });
});
