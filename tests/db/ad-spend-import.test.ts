// B4.6 (docs/loyiha.md 17): ad spend from an Excel file. All rows are written, or none.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_SOURCES, DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx((tx) => tx.exec('delete from public.ad_spend'));
});
afterAll(async () => {
  await db.close();
});

interface Result {
  added: number;
  changed: number;
  same: number;
  total: number;
  errors: { row: number; error: string }[];
}
type Row = { row: number; source: string; day: string; amount: number };
const load = async (tx: Tx, rows: unknown, replace = false, dry = false) =>
  (await tx.q<{ r: Result }>('select public.import_ad_spend($1, $2, $3) as r', [rows, replace, dry]))[0]!.r;
const written = async (tx: Tx) =>
  (
    await tx.q<{ day: string; source_id: string; amount: string }>(
      'select day::text, source_id, amount from public.ad_spend order by day, source_id',
    )
  ).map((x) => [x.day, x.source_id, Number(x.amount)]);
const fails = async (tx: Tx, fn: () => Promise<unknown>, code: RegExp) => {
  await tx.exec('savepoint s');
  await expect(fn()).rejects.toThrow(code);
  await tx.exec('rollback to savepoint s');
};
const names = async (tx: Tx) =>
  Object.fromEntries(
    (await tx.q<{ id: string; name: string }>('select id, name from public.sources')).map((x) => [x.id, x.name]),
  );
const FB = DEMO_SOURCES.facebook;
const IG = DEMO_SOURCES.instagram;
const admin = (fn: (tx: Tx, two: Row[], n: Record<string, string>) => Promise<void>) =>
  asUser(db, DEMO_USERS.admin, async (tx) => {
    const n = await names(tx);
    await fn(
      tx,
      [
        { row: 2, source: n[FB]!, day: '2026-01-05', amount: 250_000 },
        { row: 3, source: n[IG]!, day: '2026-01-05', amount: 0 },
      ],
      n,
    );
  });

describe('import_ad_spend', () => {
  it('writes every row and tells the sum', () =>
    admin(async (tx, two) => {
      expect(await load(tx, two)).toEqual({ added: 2, changed: 0, same: 0, total: 250_000, errors: [] });
      expect(await written(tx)).toEqual([
        ['2026-01-05', FB, 250_000],
        ['2026-01-05', IG, 0],
      ]);
    }));

  it('the check writes nothing', () =>
    admin(async (tx, two) => {
      expect(await load(tx, two, false, true)).toMatchObject({ added: 2, total: 250_000 });
      expect(await written(tx)).toEqual([]);
    }));

  it('the source is found by name: capitals, spaces and the kind of apostrophe do not matter', () =>
    admin(async (tx, two, n) => {
      const r = await load(tx, [{ ...two[0], source: `  ${n[FB]!.toUpperCase().replace(' ', '  ')} ` }]);
      expect(r).toMatchObject({ added: 1, errors: [] });
    }));

  it('the same file again changes nothing; another sum is written only on purpose', () =>
    admin(async (tx, two) => {
      await load(tx, two);
      expect(await load(tx, two)).toMatchObject({ added: 0, changed: 0, same: 2 });
      const more = [{ ...two[0]!, amount: 300_000 }, two[1]!, { ...two[0]!, row: 4, day: '2026-01-06' }];
      await fails(tx, () => load(tx, more), /SPEND_EXISTS/);
      // The check says it without an error.
      expect(await load(tx, more, false, true)).toMatchObject({ added: 1, changed: 1, same: 1 });
      expect(await load(tx, more, true)).toMatchObject({ added: 1, changed: 1, same: 1 });
      expect((await written(tx)).map((x) => x[2])).toEqual([300_000, 0, 250_000]);
    }));

  it('one bad row: nothing is written and each bad row is named', () =>
    admin(async (tx, two, n) => {
      const r = await load(tx, [
        ...two,
        { row: 4, source: 'Yo‘q manba', day: '2026-01-05', amount: 1 },
        { row: 5, source: n[FB], day: '2199-01-01', amount: 1 },
        { row: 6, source: n[FB], day: '1999-01-01', amount: 1 },
        { row: 7, source: n[FB], day: '2026-01-07', amount: 10_000_000_001 },
        { row: 8, source: n[FB], day: '2026-01-07', amount: -1 },
        { row: 9, source: n[FB], day: '2026-01-05', amount: 5 },
      ]);
      expect(r.errors.map((e) => e.row)).toEqual([4, 5, 6, 7, 8, 9]);
      expect(r.errors[0]!.error).toContain('Yo‘q manba');
      expect(r.errors[1]!.error).toContain('kelajak');
      expect(r.errors[5]!.error).toContain('2-qator');
      expect(await written(tx)).toEqual([]);
    }));

  it('internal sources ("Qo‘lda", "Excel import") are not ads', () =>
    admin(async (tx, two, n) => {
      const r = await load(tx, [{ ...two[0], source: n[DEMO_SOURCES.manual] }]);
      expect(r.errors).toHaveLength(1);
    }));

  it('a switched off source keeps its old spend, but an active one with the same name wins', async () => {
    const dead = '00000000-0000-4000-8000-0000000005f1';
    await db.tx((tx) =>
      tx.exec(`insert into public.sources (id, name, kind, public_key, is_active) values
        ('${dead}', 'Eski reklama', 'website', 'test-eski-1', false),
        ('00000000-0000-4000-8000-0000000005f2', 'Ikki xil', 'website', 'test-eski-2', false),
        ('00000000-0000-4000-8000-0000000005f3', 'ikki xil', 'website', 'test-eski-3', true),
        ('00000000-0000-4000-8000-0000000005f4', 'Egizak', 'website', 'test-eski-4', true),
        ('00000000-0000-4000-8000-0000000005f5', 'egizak', 'website', 'test-eski-5', true)`),
    );
    await admin(async (tx, two) => {
      const r = await load(tx, [
        { ...two[0], source: 'Eski reklama' },
        { ...two[0], row: 3, source: 'Ikki xil' },
      ]);
      expect(r).toMatchObject({ added: 2, errors: [] });
      expect((await written(tx)).map((x) => x[1])).toEqual([dead, '00000000-0000-4000-8000-0000000005f3']);
      // Two active sources of one name: the file cannot tell which one.
      expect((await load(tx, [{ ...two[0], source: 'Egizak' }])).errors).toHaveLength(1);
    });
  });

  it('refuses an empty or a too long list', () =>
    admin(async (tx, two) => {
      await fails(tx, () => load(tx, []), /BAD_INPUT/);
      await fails(tx, () => load(tx, { a: 1 }), /BAD_INPUT/);
      await fails(tx, () => load(tx, Array(3001).fill(two[0])), /BAD_INPUT/);
    }));

  it('only the admin', async () => {
    for (const who of [DEMO_USERS.rop, DEMO_USERS.operator])
      await asUser(db, who, (tx) =>
        fails(tx, () => load(tx, [{ row: 2, source: 'Facebook forma', day: '2026-01-05', amount: 1 }]), /FORBIDDEN/),
      );
  });
});
