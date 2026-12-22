// B3.1 (docs/loyiha.md 17): questionnaire warnings on the card, per-product caution rules written by the admin.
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

const as = async (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);

async function fails(tx: Tx, run: () => Promise<unknown>, re: RegExp) {
  await tx.exec('savepoint expect_fail');
  await expect(run()).rejects.toThrow(re);
  await tx.exec('rollback to savepoint expect_fail');
}

type Row = {
  product_id: string | null;
  kind: string;
  status: 'warn' | 'ask';
  answer: string | null;
  rule: string | null;
};

const rule = (tx: Tx, p: Record<string, unknown>) => tx.q('select public.admin_save_product_caution($1)', [p]);
const cautions = (tx: Tx, lead: string) =>
  tx.q<Row>('select * from public.lead_cautions($1) order by kind, product_id', [lead]);
const profile = (tx: Tx, lead: string, p: Record<string, unknown>) =>
  tx.q('select public.save_customer_profile($1, $2)', [lead, p]);

const EMPTY = { age: '', gender: '', chronic: '', pregnancy: '', allergy: '' };

/** Two products without rules and an open lead of the demo operator with an empty questionnaire. */
async function setup(tx: Tx) {
  await tx.exec('reset role');
  await tx.exec('delete from public.product_cautions');
  await tx.exec('set local role authenticated');
  await as(tx, DEMO_USERS.operator);
  const [l] = await tx.q<{ id: string }>(
    `select id from public.v_leads where owner_id = $1 and stage = 'consulting' order by created_at limit 1`,
    [DEMO_USERS.operator],
  );
  const products = await tx.q<{ id: string }>('select id from public.products order by sort limit 2');
  await profile(tx, l!.id, EMPTY);
  return { lead: l!.id, a: products[0]!.id, b: products[1]!.id };
}
const of = (rows: Row[], product: string | null) => rows.filter((r) => r.product_id === product);

describe('questionnaire warnings (B3.1)', () => {
  it('no rules and no answers: nothing to warn about', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead } = await setup(tx);
      expect(await cautions(tx, lead)).toEqual([]);
    });
  });

  it('a risky answer warns with the product rule; without a rule it still warns', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead, a, b } = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      await rule(tx, { product_id: a, pregnancy: 'Homiladorga sotilmaydi' });
      await as(tx, DEMO_USERS.operator);
      await profile(tx, lead, { pregnancy: '6 oylik homilador' });
      const rows = await cautions(tx, lead);
      const warn = { kind: 'pregnancy', status: 'warn', answer: '6 oylik homilador' };
      expect(of(rows, a)).toEqual([{ product_id: a, ...warn, rule: 'Homiladorga sotilmaydi' }]);
      expect(of(rows, b)).toEqual([{ product_id: b, ...warn, rule: null }]);
      // Lead without a chosen product: the same warning on its own.
      expect(of(rows, null)).toEqual([{ product_id: null, ...warn, rule: null }]);
    });
  });

  it('"yo‘q" in its usual spellings is not a warning; anything unclear is', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead } = await setup(tx);
      for (const no of [
        'yo‘q',
        "Yo'q",
        'YOQ',
        'yoʻq.',
        'yo q',
        '-',
        '0',
        'hozir yo‘q',
        'Hech qanday kasallik yo‘q',
        'нет',
        'Йўқ',
        'net',
      ]) {
        await profile(tx, lead, { chronic: no });
        expect(await cautions(tx, lead), no).toEqual([]);
      }
      for (const no of ['Homilador emas, emizmaydi', 'homilador emas va emizmaydi']) {
        await profile(tx, lead, { chronic: '', pregnancy: no });
        expect(await cautions(tx, lead), no).toEqual([]);
      }
      await profile(tx, lead, { pregnancy: '' });
      for (const yes of ['gastrit', 'yo‘q, lekin bosimi bor', 'qandli diabet', 'bilmaydi', 'yo‘q?']) {
        await profile(tx, lead, { chronic: yes });
        expect(
          (await cautions(tx, lead)).map((r) => r.status),
          yes,
        ).toContain('warn');
      }
      // Half an answer (only pregnancy or only breastfeeding) is unclear too.
      for (const yes of ['homilador emas, emizadi', 'emizmaydi', 'homilador emas']) {
        await profile(tx, lead, { chronic: '', pregnancy: yes });
        expect(
          (await cautions(tx, lead)).map((r) => r.status),
          yes,
        ).toContain('warn');
      }
    });
  });

  it('a product rule with an empty answer asks the operator to ask; "yo‘q" settles it', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead, a, b } = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      await rule(tx, {
        product_id: a,
        pregnancy: 'Mumkin emas',
        allergy: 'Baliq bor',
        chronic: 'Shifokor ruxsati kerak',
      });
      await as(tx, DEMO_USERS.operator);
      let rows = await cautions(tx, lead);
      expect(of(rows, a).map((r) => [r.kind, r.status])).toEqual([
        ['allergy', 'ask'],
        ['chronic', 'ask'],
        ['pregnancy', 'ask'],
      ]);
      expect(of(rows, b)).toEqual([]);
      // Pregnancy is not asked about a man.
      await profile(tx, lead, { gender: 'erkak', allergy: 'yo‘q' });
      rows = await cautions(tx, lead);
      expect(of(rows, a).map((r) => r.kind)).toEqual(['chronic']);
    });
  });

  it('age: outside the product range warns, inside is quiet, unknown asks', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead, a } = await setup(tx);
      await as(tx, DEMO_USERS.admin);
      await rule(tx, { product_id: a, min_age: '18', max_age: '60', age_note: 'Bolalarga Kids bering' });
      await as(tx, DEMO_USERS.operator);
      const check = async (age: string) => {
        await profile(tx, lead, { age });
        return (await cautions(tx, lead)).map((r) => [r.kind, r.status, r.answer, r.rule]);
      };
      const text = '18–60 yosh uchun. Bolalarga Kids bering';
      expect(await check('')).toEqual([['age', 'ask', null, text]]);
      expect(await check('17')).toEqual([['age', 'warn', '17', text]]);
      expect(await check('18')).toEqual([]);
      expect(await check('60')).toEqual([]);
      expect(await check('61')).toEqual([['age', 'warn', '61', text]]);
      await as(tx, DEMO_USERS.admin);
      await rule(tx, { product_id: a, min_age: '18' });
      await as(tx, DEMO_USERS.operator);
      expect(await check('17')).toEqual([['age', 'warn', '17', '18 yoshdan']]);
      expect(await check('90')).toEqual([]);
      await as(tx, DEMO_USERS.admin);
      await rule(tx, { product_id: a, max_age: '12' });
      await as(tx, DEMO_USERS.operator);
      expect(await check('13')).toEqual([['age', 'warn', '13', '12 yoshgacha']]);
    });
  });

  it('rules: only the admin writes them, bad values are refused, an empty form removes the rule', async () => {
    await asUser(db, DEMO_USERS.admin, async (tx) => {
      const { a } = await setup(tx);
      for (const who of [DEMO_USERS.operator, DEMO_USERS.rop]) {
        await as(tx, who);
        await fails(tx, () => rule(tx, { product_id: a, chronic: 'x' }), /FORBIDDEN/);
        await fails(
          tx,
          () => tx.q('insert into public.product_cautions (product_id) values ($1)', [a]),
          /permission denied/,
        );
      }
      await as(tx, DEMO_USERS.admin);
      await fails(tx, () => rule(tx, { product_id: a, min_age: '60', max_age: '18' }), /CAUTION_AGE/);
      await fails(tx, () => rule(tx, { product_id: a, min_age: '130' }), /CAUTION_AGE/);
      await fails(tx, () => rule(tx, { product_id: a, chronic: 'x'.repeat(301) }), /CAUTION_LONG/);
      await fails(tx, () => rule(tx, { product_id: a, age_note: 'izoh' }), /CAUTION_AGE/);
      await fails(
        tx,
        () => rule(tx, { product_id: '00000000-0000-4000-8000-00000000dead', chronic: 'x' }),
        /NOT_FOUND/,
      );
      await rule(tx, { product_id: a, chronic: '  Shifokor ruxsati  ' });
      const read = () => tx.q<{ chronic: string }>('select chronic from public.product_cautions');
      expect(await read()).toEqual([{ chronic: 'Shifokor ruxsati' }]);
      await rule(tx, { product_id: a, chronic: ' ' });
      expect(await read()).toEqual([]);
    });
  });

  it('another operator cannot read the warnings (health answers) of a lead that is not theirs', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead } = await setup(tx);
      await profile(tx, lead, { allergy: 'baliq' });
      expect(await cautions(tx, lead)).not.toEqual([]);
      await as(tx, DEMO_USERS.operator2);
      expect(await cautions(tx, lead)).toEqual([]);
      await as(tx, DEMO_USERS.rop);
      expect(await cautions(tx, lead)).not.toEqual([]);
      await as(tx, '00000000-0000-4000-8000-0000000000ff');
      expect(await cautions(tx, lead)).toEqual([]);
    });
  });

  it('the health answer never reaches the lead history', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { lead } = await setup(tx);
      await profile(tx, lead, { allergy: 'maxfiy-javob-77' });
      await cautions(tx, lead);
      const rows = await tx.q(
        `select 1 from public.v_lead_events where lead_id = $1 and (note like '%maxfiy-javob-77%' or data::text like '%maxfiy-javob-77%')`,
        [lead],
      );
      expect(rows).toEqual([]);
    });
  });
});
