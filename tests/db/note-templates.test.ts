import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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

const add = async (tx: Tx, text: string) =>
  (await tx.q<{ id: string }>('select public.add_note_template($1) as id', [text]))[0]!.id;
const mine = async (tx: Tx) =>
  (await tx.q<{ text: string }>('select text from public.note_templates order by created_at, id')).map((r) => r.text);

/** The standard ones everybody starts with (U31). */
const STANDARD = [
  'Qimmat dedi',
  'Oilasi bilan maslahatlashadi',
  'Shifokor bilan maslahatlashadi',
  'Ertaga qo‘ng‘iroq qilishni so‘radi',
  'Kechqurun qo‘ng‘iroq qilish kerak',
  'Narxini so‘radi, o‘ylab ko‘radi',
  'Telefoni o‘chiq',
  'Pul tushgach oladi',
];

describe('own ready notes (note_templates, V7-7)', () => {
  it('an operator adds, reads and deletes only their own ready notes', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await add(tx, '  Ertaga ishda bo‘ladi  ');
      expect(await mine(tx)).toEqual([...STANDARD, 'Ertaga ishda bo‘ladi']);
      // The same text twice stays one row.
      expect(await add(tx, 'Ertaga ishda bo‘ladi')).toBe(id);
      await tx.q('delete from public.note_templates where id = $1', [id]);
      expect(await mine(tx)).toEqual(STANDARD);
    });
  });

  it('another user can neither see nor delete them', async () => {
    let id = '';
    await asOwner(db, async (tx) => {
      // Committed rows are needed across users: add as operator inside the owner transaction.
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: DEMO_USERS.operator })]);
      await tx.q('set local role authenticated');
      id = await add(tx, 'Faqat menga');
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: DEMO_USERS.operator2 })]);
      expect(await mine(tx)).toEqual(STANDARD);
      const gone = await tx.q('delete from public.note_templates where id = $1 returning id', [id]);
      expect(gone).toEqual([]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: DEMO_USERS.admin })]);
      expect(await mine(tx)).toEqual(STANDARD);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: DEMO_USERS.operator })]);
      expect(await mine(tx)).toEqual([...STANDARD, 'Faqat menga']);
    });
  });

  it('cannot be written directly or for someone else', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await expect(
        tx.q('insert into public.note_templates (user_id, text) values ($1, $2)', [DEMO_USERS.operator2, 'Begona']),
      ).rejects.toThrow(/permission denied|row-level security/);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await expect(tx.q("update public.note_templates set text = 'x'")).rejects.toThrow(/permission denied/);
    });
  });

  it('checks the text: not empty, at most 300 characters', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await expect(add(tx, '   ')).rejects.toThrow(/TEMPLATE_TEXT/);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await expect(add(tx, 'a'.repeat(301))).rejects.toThrow(/TEMPLATE_TEXT/);
    });
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      expect(await add(tx, 'b'.repeat(300))).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  it('the standard ones can be removed, and come before the own ones of a person who was here already', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      await tx.q("delete from public.note_templates where text = 'Telefoni o‘chiq'");
      expect(await mine(tx)).toEqual(STANDARD.filter((t) => t !== 'Telefoni o‘chiq'));
    });
    await asOwner(db, async (tx) => {
      const u = DEMO_USERS.operator;
      await tx.q('delete from public.note_templates where user_id = $1', [u]);
      await tx.q(
        "insert into public.note_templates (user_id, text, created_at) values ($1, 'Meniki', '2026-12-10'), ($1, 'Qimmat dedi', '2026-12-11')",
        [u],
      );
      await tx.q("select app_private.give_quick_notes($1, '2026-12-09')", [u]);
      const all = await tx.q<{ text: string }>(
        'select text from public.note_templates where user_id = $1 order by created_at, id',
        [u],
      );
      expect(all.map((r) => r.text)).toEqual([...STANDARD.slice(1), 'Meniki', 'Qimmat dedi']);
    });
  });

  it('keeps at most 50 per user', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      for (let n = STANDARD.length + 1; n <= 50; n++) await add(tx, `Izoh ${n}`);
      await expect(add(tx, 'Izoh 51')).rejects.toThrow(/TEMPLATE_LIMIT/);
    });
    // Another user has their own 50.
    await asUser(db, DEMO_USERS.operator2, async (tx) => {
      expect(await add(tx, 'Izoh 1')).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  it('needs a signed-in user', async () => {
    await asUser(db, '00000000-0000-4000-8000-0000000000ff', async (tx) => {
      await expect(add(tx, 'Kimdir')).rejects.toThrow(/AUTH/);
    });
  });
});
