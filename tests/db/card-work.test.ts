import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

/** U31, card 1:1 with the approved picture: closing tasks, reassigning, order lines with a price, scripts. */
let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const one = async <T>(tx: Tx, sql: string, params: unknown[] = []) => (await tx.q<{ r: T }>(sql, params))[0]?.r as T;
const newLead = async (tx: Tx, name: string, phone: string) =>
  (await one<{ id: string }>(tx, 'select public.create_lead($1) as r', [{ full_name: name, phone }])).id;
const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid, role: 'authenticated' })]);
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
const open = (tx: Tx, lead: string) =>
  tx.q<{ id: string; kind: string; title: string | null; due_at: Date; created_by: string | null }>(
    `select id, kind, title, due_at, created_by from public.tasks
      where lead_id = $1 and done_at is null and canceled_at is null order by due_at`,
    [lead],
  );
const close = (tx: Tx, task: string, p: object = {}) => tx.q('select public.close_task($1, $2)', [task, p]);
const refused = async (tx: Tx, fn: () => Promise<unknown>, text: RegExp) => {
  await tx.exec('savepoint s');
  await expect(fn()).rejects.toThrow(text);
  await tx.exec('rollback to savepoint s');
};

describe('closing a task on the card', () => {
  it('a call task closes without a stage change, as long as the next call is set', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Yopish sinov', '97 004 63 01');
      const [call] = await open(tx, id);
      await refused(tx, () => close(tx, call!.id), /NEED_NEXT: Keyingi qo‘ng‘iroq vaqtini tanlang/);
      await refused(tx, () => close(tx, call!.id, { next_due_at: inHours(-2) }), /DUE_PAST/);
      const next = inHours(20);
      await close(tx, call!.id, { note: 'Kechqurun telefon qilishni so‘radi.', next_due_at: next });
      const now = await open(tx, id);
      expect(now).toHaveLength(1);
      expect(now[0]!.due_at.toISOString()).toBe(next);
      const [lead] = await tx.q('select stage, first_call_at from public.leads where id = $1', [id]);
      expect(lead!.stage).toBe('new');
      expect(lead!.first_call_at).not.toBeNull();
      const [done] = await tx.q(
        `select note, data from public.v_lead_events where lead_id = $1 and kind = 'task_done' order by id desc limit 1`,
        [id],
      );
      expect(done).toMatchObject({ note: 'call', data: { comment: 'Kechqurun telefon qilishni so‘radi.' } });
    });
  });

  it('with another open task left nothing else is asked; a closed lead needs no next call', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Ikki vazifa', '97 004 63 02');
      const mine = await one<string>(tx, 'select public.create_task($1) as r', [
        { lead_id: id, title: 'Allergiyasini so‘rab yozing', due_at: inHours(3) },
      ]);
      await close(tx, mine);
      expect(await open(tx, id)).toHaveLength(1);
      await tx.q('select public.change_stage($1, $2, $3)', [id, 'refused', { reason: 'expensive' }]);
      const later = await one<string>(tx, 'select public.create_task($1) as r', [
        { lead_id: id, title: 'Bir oydan keyin eslatish', due_at: inHours(5) },
      ]);
      await close(tx, later);
      expect(await open(tx, id)).toHaveLength(0);
    });
  });

  it('can change the stage in the same step, with the same rules as the stage row', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Etap bilan', '97 004 63 03');
      const [call] = await open(tx, id);
      await refused(tx, () => close(tx, call!.id, { stage: 'callback' }), /DUE_REQUIRED/);
      await refused(tx, () => close(tx, call!.id, { stage: 'refused', data: { reason: 'other' } }), /NOTE_REQUIRED/);
      await close(tx, call!.id, { note: 'Vaqt aytdi', stage: 'callback', data: { due_at: inHours(4) } });
      const [lead] = await tx.q('select stage from public.leads where id = $1', [id]);
      expect(lead!.stage).toBe('callback');
      const now = await open(tx, id);
      expect(now).toHaveLength(1);
      expect(now[0]!.kind).toBe('callback');
      const kinds = await tx.q(`select kind from public.v_lead_events where lead_id = $1 order by id desc limit 2`, [
        id,
      ]);
      expect(kinds.map((k) => k.kind)).toEqual(['stage', 'task_done']);
      // "Boshqa" needs words: the closing comment is enough.
      await close(tx, now[0]!.id, { note: 'Eri ruxsat bermadi', stage: 'refused', data: { reason: 'other' } });
      expect(await one(tx, 'select lost_note as r from public.leads where id = $1', [id])).toBe('Eri ruxsat bermadi');
    });
  });

  it('a task set by the ROP reaches the operator of the lead', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'ROP vazifasi', '97 004 63 04');
      await as(tx, DEMO_USERS.rop);
      const t = await one<string>(tx, 'select public.create_task($1) as r', [
        { lead_id: id, title: 'Allergiyasini so‘rang', due_at: inHours(2) },
      ]);
      await as(tx, DEMO_USERS.operator);
      expect((await open(tx, id)).find((x) => x.id === t)?.created_by).toBe(DEMO_USERS.rop);
      await close(tx, t);
    });
  });
});

describe('the responsible operator', () => {
  it('ROP sees who worked with the client and their orders, and hands the client over with a reason', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const products = await tx.q<{ id: string }>('select id from public.products order by sort limit 1');
      const id = await newLead(tx, 'Mas’ul sinov', '97 004 63 05');
      await tx.q('select public.change_stage($1, $2, $3)', [
        id,
        'confirmed',
        { order: { total: 400_000, items: [{ product_id: products[0]!.id, qty: 1 }] } },
      ]);
      await refused(tx, () => tx.q('select * from public.lead_owners($1)', [id]), /FORBIDDEN/);
      await as(tx, DEMO_USERS.rop);
      const cand = await tx.q<{
        id: string;
        sold_at: Date | null;
        worked: boolean;
        open_leads: number;
        overdue: number;
      }>('select * from public.owner_candidates($1)', [id]);
      expect(cand.map((c) => c.id)).toEqual([DEMO_USERS.operator2]);
      expect(cand[0]).toMatchObject({ worked: false, sold_at: null });
      expect(cand[0]!.open_leads).toBeGreaterThan(0);
      expect(
        await one(tx, 'select public.assign_leads($1::uuid[], $2, $3) as r', [[id], DEMO_USERS.operator2, 'Ta’tilda']),
      ).toBe(1);
      const owners = await tx.q<{
        name: string;
        until: Date | null;
        reason: string | null;
        orders: { total: number }[];
      }>('select * from public.lead_owners($1)', [id]);
      expect(owners.map((o) => o.name)).toEqual(['Kamola Nazarova', 'Dilnoza Karimova']);
      expect(owners[0]).toMatchObject({ until: null, reason: 'Ta’tilda', orders: [] });
      expect(owners[1]!.until).not.toBeNull();
      expect(owners[1]!.orders.map((o) => o.total)).toEqual([400_000]);
      const back = await tx.q<{ id: string; sold_at: Date | null; worked: boolean }>(
        'select * from public.owner_candidates($1)',
        [id],
      );
      expect(back[0]).toMatchObject({ id: DEMO_USERS.operator, worked: true });
      expect(back[0]!.sold_at).not.toBeNull();
    });
  });

  it('assign_leads still works with two arguments', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Eski chaqiruv', '97 004 63 06');
      await as(tx, DEMO_USERS.rop);
      expect(await one(tx, 'select public.assign_leads($1::uuid[], $2) as r', [[id], DEMO_USERS.operator2])).toBe(1);
    });
  });
});

describe('order lines with a hand-typed price', () => {
  const products = (tx: Tx) => tx.q<{ id: string }>('select id from public.products order by sort limit 2');
  const order = async (tx: Tx, id: string, o: object) =>
    tx.q('select public.change_stage($1, $2, $3)', [id, 'confirmed', { order: o }]);

  it('the total is the sum of the lines; each line keeps its price', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const [a, b] = await products(tx);
      const id = await newLead(tx, 'Savat sinov', '97 004 63 07');
      await order(tx, id, {
        total: 1,
        items: [
          { product_id: a!.id, qty: 2, price: 750_000 },
          { product_id: b!.id, qty: 1, price: 400_000 },
        ],
      });
      expect(await one(tx, `select order_total as r from public.v_leads where id = $1`, [id])).toBe(1_150_000);
      const lines = await tx.q(
        `select i.qty, i.price from public.order_items i join public.orders o on o.id = i.order_id where o.lead_id = $1 order by i.price`,
        [id],
      );
      expect(lines).toEqual([
        { qty: 1, price: 400_000 },
        { qty: 2, price: 750_000 },
      ]);
    });
  });

  it('refuses a line without a price next to priced ones and a zero price; the old form with one total still works', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const [a, b] = await products(tx);
      const id = await newLead(tx, 'Savat xato', '97 004 63 08');
      const bad = (items: object[]) => refused(tx, () => order(tx, id, { items }), /PRICE_REQUIRED/);
      await bad([
        { product_id: a!.id, qty: 1, price: 400_000 },
        { product_id: b!.id, qty: 1 },
      ]);
      await bad([{ product_id: a!.id, qty: 1, price: 0 }]);
      await order(tx, id, { total: 950_000, items: [{ product_id: a!.id, qty: 4 }] });
      expect(await one(tx, `select order_total as r from public.v_leads where id = $1`, [id])).toBe(950_000);
    });
  });

  it('an order address inside the client’s own district updates only the street', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const [a] = await products(tx);
      const save = async (phone: string, address: string) => {
        const id = await newLead(tx, 'Manzil zakaz', phone);
        await tx.q('select public.update_lead($1, $2)', [
          id,
          { region: 'Qashqadaryo', district: 'Qarshi shahri', address: 'Eski 1' },
        ]);
        await order(tx, id, { address, items: [{ product_id: a!.id, qty: 1, price: 400_000 }] });
        return (await tx.q('select region, district, address from public.v_leads where id = $1', [id]))[0];
      };
      const home = { region: 'Qashqadaryo', district: 'Qarshi shahri' };
      expect(await save('97 004 63 09', 'Qashqadaryo, Qarshi shahri, Nasaf 12')).toEqual({
        ...home,
        address: 'Nasaf 12',
      });
      expect(await save('97 004 63 10', 'Buxoro, Kogon, Navoiy 3')).toEqual({ ...home, address: 'Eski 1' });
    });
  });
});

describe('scripts by ailment', () => {
  it('everyone reads the sample scripts; only the admin changes them, and a change is no longer a sample', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const list = await tx.q<{ id: string; title: string; questions: string[]; is_sample: boolean }>(
        'select id, title, questions, is_sample from public.sales_scripts order by sort',
      );
      expect(list.map((s) => s.title)).toEqual([
        'Qon bosimi',
        'Bo‘g‘im og‘rig‘i',
        'Uyqusizlik',
        'Qandli diabet',
        'Oshqozon',
      ]);
      expect(list.every((s) => s.is_sample && s.questions.length === 3)).toBe(true);
      const edit = { id: list[0]!.id, title: 'Qon bosimi', questions: ['Bosimingiz nechchi?', ' '], explain: 'Matn' };
      await refused(tx, () => tx.q('select public.admin_save_script($1)', [edit]), /FORBIDDEN/);
      await as(tx, DEMO_USERS.admin);
      await tx.q('select public.admin_save_script($1)', [edit]);
      const [s] = await tx.q('select questions, explain, is_sample from public.sales_scripts where id = $1', [edit.id]);
      expect(s).toEqual({ questions: ['Bosimingiz nechchi?'], explain: 'Matn', is_sample: false });
      await refused(tx, () => tx.q('select public.admin_save_script($1)', [{ title: 'Uyqusizlik' }]), /SCRIPT_EXISTS/);
      const id = await one<string>(tx, 'select public.admin_save_script($1) as r', [{ title: 'Jigar' }]);
      await tx.q('select public.admin_delete_script($1)', [id]);
      expect(await tx.q('select id from public.sales_scripts where id = $1', [id])).toEqual([]);
    });
  });

  it('no script promises a cure', async () => {
    await asOwner(db, async (tx) => {
      const [t] = await tx.q<{ t: string }>(
        `select string_agg(concat_ws(' ', title, greeting, array_to_string(questions, ' '), explain, objection), ' ') as t from public.sales_scripts`,
      );
      expect(t!.t).not.toMatch(/davolaydi|kafolat|\bdori/i);
    });
  });
});
