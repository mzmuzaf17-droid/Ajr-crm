// B3.3 (docs/loyiha.md 17): objections library per product; the admin writes, every worker reads.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx((tx) => tx.exec('delete from public.product_objections'));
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
  (await tx.q<{ id: string }>('select public.admin_save_objection($1) as id', [p]))[0]!.id;
const remove = (tx: Tx, id: string) => tx.q('select public.admin_delete_objection($1)', [id]);
const list = (tx: Tx) =>
  tx.q<{ product_id: string | null; question: string; answer: string; sort: number }>(
    'select product_id, question, answer, sort from public.product_objections order by sort, question',
  );
const product = async (tx: Tx) => (await tx.q<{ id: string }>('select id from public.products order by sort'))[0]!.id;
const GONE = '00000000-0000-4000-8000-00000000dead';

describe('objections library (B3.3)', () => {
  it('the admin adds one for a product and one for all products, edits and deletes', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const p = await product(tx);
      const a = await save(tx, { product_id: p, question: ' Qimmat ', answer: ' Javob\nikki qator ', sort: '2' });
      const b = await save(tx, { product_id: '', question: 'O‘ylab ko‘raman', answer: 'Javob' });
      expect(await list(tx)).toEqual([
        { product_id: null, question: 'O‘ylab ko‘raman', answer: 'Javob', sort: 0 },
        { product_id: p, question: 'Qimmat', answer: 'Javob\nikki qator', sort: 2 },
      ]);
      expect(await save(tx, { id: a, product_id: '', question: 'Qimmat-ku', answer: 'Yangi', sort: '0' })).toBe(a);
      await remove(tx, b);
      expect(await list(tx)).toEqual([{ product_id: null, question: 'Qimmat-ku', answer: 'Yangi', sort: 0 }]);
    });
  });

  it('refuses bad values', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const ok = { question: 'Qimmat', answer: 'Javob' };
      await fails(tx, () => save(tx, { ...ok, question: ' ' }), /OBJECTION_TEXT/);
      await fails(tx, () => save(tx, { ...ok, answer: '' }), /OBJECTION_TEXT/);
      await fails(tx, () => save(tx, { ...ok, question: 'x'.repeat(201) }), /OBJECTION_LONG/);
      await fails(tx, () => save(tx, { ...ok, answer: 'x'.repeat(1001) }), /OBJECTION_LONG/);
      await fails(tx, () => save(tx, { ...ok, sort: '1001' }), /OBJECTION_SORT/);
      await fails(tx, () => save(tx, { ...ok, product_id: GONE }), /NOT_FOUND/);
      await fails(tx, () => save(tx, { ...ok, id: GONE }), /NOT_FOUND/);
      await fails(tx, () => remove(tx, GONE), /NOT_FOUND/);
    });
  });

  it('stops at 50 per product, and moving one into a full product is refused too', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const p = await product(tx);
      let last = '';
      for (let i = 0; i < 50; i++) last = await save(tx, { product_id: p, question: `Savol ${i}`, answer: 'Javob' });
      await fails(tx, () => save(tx, { product_id: p, question: 'Yana', answer: 'Javob' }), /OBJECTION_LIMIT/);
      const other = await save(tx, { question: 'Umumiy', answer: 'Javob' });
      await fails(tx, () => save(tx, { id: other, product_id: p, question: 'U', answer: 'J' }), /OBJECTION_LIMIT/);
      await save(tx, { id: last, product_id: p, question: 'Tahrir', answer: 'Javob' });
    });
  });

  it('operator and ROP only read; without a user nothing is visible', async () => {
    let id = '';
    await db.tx(async (tx) => {
      [{ id }] = (await tx.q<{ id: string }>(
        `insert into public.product_objections (question, answer) values ('Qimmat', 'Javob') returning id`,
      )) as [{ id: string }];
    });
    for (const who of [DEMO_USERS.operator, DEMO_USERS.rop])
      await asUser(db, who, async (tx) => {
        expect(await list(tx)).toHaveLength(1);
        await fails(tx, () => save(tx, { question: 'x', answer: 'y' }), /FORBIDDEN/);
        await fails(tx, () => remove(tx, id), /FORBIDDEN/);
        await fails(tx, () => tx.q(`update public.product_objections set answer = 'z'`), /permission denied/);
        await fails(tx, () => tx.q('delete from public.product_objections'), /permission denied/);
      });
    await asUser(db, '00000000-0000-4000-8000-0000000000ff', async (tx) => expect(await list(tx)).toEqual([]));
    await asOwner(db, async (tx) => {
      await tx.exec('set local role anon');
      await fails(tx, () => list(tx), /permission denied/);
    });
  });
});
