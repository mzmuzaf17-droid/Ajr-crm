// B3.2 (docs/loyiha.md 17): forbidden promises. The admin keeps the list; every worker reads it.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findClaims } from '@/features/claims/match';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}
const save = async (tx: Tx, p: Record<string, unknown>) =>
  (await tx.q<{ id: string }>('select public.admin_save_claim_rule($1) as id', [p]))[0]!.id;
const remove = (tx: Tx, id: string) => tx.q('select public.admin_delete_claim_rule($1)', [id]);
const list = (tx: Tx) =>
  tx.q<{ phrase: string; hint: string | null; exceptions: string | null }>(
    'select phrase, hint, exceptions from public.claim_rules order by created_at, phrase',
  );

describe('forbidden promises (B3.2)', () => {
  it('starts with the three phrases from the plan', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      expect((await list(tx)).map((r) => r.phrase).sort()).toEqual(['100% kafolat', 'davola', 'dori']);
    });
  });

  it('the starting list catches "davolanasiz" as a promise, but not "davolanyapti" (the client is being treated)', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const rules = await list(tx);
      const hits = (text: string) => findClaims(text, rules).map((h) => h.found);
      for (const promise of ['To‘liq davolanasiz', 'davolanib ketasiz', 'davolaydi', '100% kafolat', 'bu dori'])
        expect(hits(promise), promise).toHaveLength(1);
      for (const ok of ['Shifokorda davolanyapti', 'davolangan ekan', 'davolamaydi', 'dori emas', 'dori ichadi'])
        expect(hits(ok), ok).toEqual([]);
    });
  });

  it('the admin adds, edits and deletes; empty optional fields become null', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const id = await save(tx, { phrase: '  yon ta’siri   yo‘q ', hint: '  Bunday demang ', exceptions: ' ' });
      expect(await list(tx)).toContainEqual({ phrase: 'yon ta’siri yo‘q', hint: 'Bunday demang', exceptions: null });
      expect(await save(tx, { id, phrase: 'zararsiz', hint: '', exceptions: 'zararsizlantir' })).toBe(id);
      expect(await list(tx)).toContainEqual({ phrase: 'zararsiz', hint: null, exceptions: 'zararsizlantir' });
      await remove(tx, id);
      expect(await list(tx)).toHaveLength(3);
    });
  });

  it('refuses bad values', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const gone = '00000000-0000-4000-8000-00000000dead';
      for (const phrase of ['', ' a ', '!!!', 'x'.repeat(61)])
        await fails(tx, () => save(tx, { phrase }), /CLAIM_TEXT/);
      await fails(tx, () => save(tx, { phrase: 'soxta', hint: 'x'.repeat(201) }), /CLAIM_LONG/);
      await fails(tx, () => save(tx, { phrase: 'soxta', exceptions: 'x'.repeat(301) }), /CLAIM_LONG/);
      await fails(tx, () => save(tx, { phrase: ' DORI ' }), /CLAIM_DUPLICATE/);
      await fails(tx, () => save(tx, { id: gone, phrase: 'soxta' }), /NOT_FOUND/);
      await fails(tx, () => remove(tx, gone), /NOT_FOUND/);
    });
  });

  it('stops at 100 phrases', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      for (let i = 0; i < 97; i++) await save(tx, { phrase: `soxta ${i}` });
      await fails(tx, () => save(tx, { phrase: 'yana bitta' }), /CLAIM_LIMIT/);
    });
  });

  it('operator and ROP only read; without a user nothing is visible', async () => {
    for (const who of [DEMO_USERS.operator, DEMO_USERS.rop])
      await asUser(db, who, async (tx) => {
        expect(await list(tx)).toHaveLength(3);
        const [r] = await tx.q<{ id: string }>('select id from public.claim_rules limit 1');
        await fails(tx, () => save(tx, { phrase: 'soxta' }), /FORBIDDEN/);
        await fails(tx, () => remove(tx, r!.id), /FORBIDDEN/);
        await fails(tx, () => tx.q(`insert into public.claim_rules (phrase) values ('x2')`), /permission denied/);
        await fails(tx, () => tx.q('delete from public.claim_rules'), /permission denied/);
      });
    await asUser(db, '00000000-0000-4000-8000-0000000000ff', async (tx) => expect(await list(tx)).toEqual([]));
    await asOwner(db, async (tx) => {
      await tx.exec('set local role anon');
      await fails(tx, () => list(tx), /permission denied/);
    });
  });
});
