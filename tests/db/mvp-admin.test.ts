// MVP step 4 (docs/loyiha.md 17): admin edits funnel stage names/order and loss reasons.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const stage = (tx: Tx, p: object) => tx.q('select public.admin_save_stage($1)', [p]);
const reason = async (tx: Tx, p: object) =>
  (await tx.q<{ id: string }>('select public.admin_save_loss_reason($1) as id', [p]))[0]!.id;

describe('funnel stages (admin)', () => {
  it('admin renames and reorders a stage', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await stage(tx, { code: 'callback', name: '  Qayta qo‘ng‘iroq ', sort: 9 });
      const [r] = await tx.q('select name, sort from public.funnel_stages where code = $1', ['callback']);
      expect(r).toEqual({ name: 'Qayta qo‘ng‘iroq', sort: 9 });
    });
  });

  it('refuses empty names, unknown codes and non-admins', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(stage(tx, { code: 'new', name: ' ', sort: 1 })).rejects.toThrow(/BAD_NAME/);
    });
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(stage(tx, { code: 'xyz', name: 'A', sort: 1 })).rejects.toThrow(/NOT_FOUND/);
    });
    for (const uid of [DEMO_USERS.rop, DEMO_USERS.operator, DEMO_USERS.logistics]) {
      await asUser(db, uid, async (tx) => {
        await expect(stage(tx, { code: 'new', name: 'A', sort: 1 })).rejects.toThrow(/FORBIDDEN/);
      });
    }
  });
});

describe('loss reasons (admin)', () => {
  it('admin adds, renames and switches off a reason', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const id = await reason(tx, { name: 'Pul yo‘q', sort: 7 });
      await reason(tx, { id, name: 'Puli yo‘q', sort: 7, is_active: false });
      const [r] = await tx.q('select name, is_active from public.loss_reasons where id = $1', [id]);
      expect(r).toEqual({ name: 'Puli yo‘q', is_active: false });
    });
  });

  it('refuses a duplicate name and non-admins', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      await expect(reason(tx, { name: 'Qimmat', sort: 1 })).rejects.toThrow(/NAME_TAKEN/);
    });
    await asUser(db, DEMO_USERS.rop, async (tx) => {
      await expect(reason(tx, { name: 'Yangi', sort: 1 })).rejects.toThrow(/FORBIDDEN/);
    });
  });
});
