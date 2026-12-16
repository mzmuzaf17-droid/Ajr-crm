// Backend plan step 8: the admin can take export / import / reports away from a role (never give beyond the default).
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
const perms = async (tx: Tx) => (await tx.q<{ me: { perms: string[] } }>('select public.me() as me'))[0]!.me.perms;
const setPerm = (tx: Tx, role: string, perm: string, on: boolean) =>
  tx.q('select public.admin_set_perm($1, $2, $3)', [role, perm, on]);

describe('role permissions', () => {
  it('defaults keep today’s rules', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      expect((await perms(tx)).sort()).toEqual(['export', 'import', 'reports']);
      await as(tx, U.rop);
      expect((await perms(tx)).sort()).toEqual(['export', 'import', 'reports']);
      await as(tx, U.accountant);
      expect(await perms(tx)).toEqual(['reports']);
      await as(tx, U.operator);
      expect(await perms(tx)).toEqual([]);
    });
  });

  it('turning export off for ROP blocks log_export (and so the Excel file)', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await setPerm(tx, 'rop', 'export', false);
      await as(tx, U.rop);
      expect(await perms(tx)).not.toContain('export');
      await expect(tx.q(`select public.log_export('{}', 1)`)).rejects.toThrow(/FORBIDDEN|ruxsat/);
    });
  });

  it('import and reports off are enforced in SQL', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await setPerm(tx, 'rop', 'import', false);
      await setPerm(tx, 'accountant', 'reports', false);
      await as(tx, U.rop);
      await expect(tx.q(`select public.import_leads('[]')`)).rejects.toThrow(/ruxsat/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await setPerm(tx, 'accountant', 'reports', false);
      await as(tx, U.accountant);
      await expect(tx.q('select * from public.salary_report()')).rejects.toThrow(/ruxsat/);
    });
  });

  it('a right is never given beyond the default; the admin keeps everything; only the admin edits', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(setPerm(tx, 'operator', 'export', true)).rejects.toThrow(/berilmaydi/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(setPerm(tx, 'admin', 'export', false)).rejects.toThrow(/berilmaydi/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.rop);
      await expect(setPerm(tx, 'rop', 'export', true)).rejects.toThrow();
    });
  });
});
