import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

/** U31, card 1:1 with the approved picture: extra contacts, district, mentions, replies, "Chat" and who may open the card. */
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
const openCard = (tx: Tx, lead: string) => tx.q(`select set_config('app.open_lead', $1, true)`, [lead]);
const seen = async (tx: Tx, lead: string) =>
  (await tx.q('select id from public.v_leads where id = $1', [lead])).length === 1;

describe('address in three parts', () => {
  it('saves the district; a new region clears district and street, a new district clears the street', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Manzil sinov', '97 004 61 01');
      const place = async () =>
        (await tx.q('select region, district, address from public.v_leads where id = $1', [id]))[0];
      const save = (p: object) => tx.q('select public.update_lead($1, $2)', [id, p]);
      // An address written before districts existed is kept when the district is chosen for the first time.
      await save({ region: 'Qashqadaryo', address: 'Nasaf ko‘chasi 5' });
      await save({ district: 'Qarshi shahri' });
      expect(await place()).toEqual({ region: 'Qashqadaryo', district: 'Qarshi shahri', address: 'Nasaf ko‘chasi 5' });
      await save({ district: 'Koson tumani' });
      expect(await place()).toEqual({ region: 'Qashqadaryo', district: 'Koson tumani', address: null });
      await save({ address: 'Navoiy 7' });
      await save({ region: 'Buxoro' });
      expect(await place()).toEqual({ region: 'Buxoro', district: null, address: null });
      await save({ region: 'Navoiy', district: 'Zarafshon shahri', address: 'Tinchlik 1' });
      expect(await place()).toEqual({ region: 'Navoiy', district: 'Zarafshon shahri', address: 'Tinchlik 1' });
    });
  });
});

describe('extra contacts of a customer', () => {
  it('adds, changes and removes a contact; the number is checked', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kontakt sinov', '97 004 61 02');
      const save = (p: object) => one<string>(tx, 'select public.save_contact($1, $2) as r', [id, p]);
      const list = () =>
        tx.q(
          `select k.name, k.phone_e164 from public.customer_contacts k join public.leads l using (customer_id)
            where l.id = $1 order by k.created_at, k.id`,
          [id],
        );
      const refused = async (p: object, text: RegExp) => {
        await tx.exec('savepoint s');
        await expect(save(p)).rejects.toThrow(text);
        await tx.exec('rollback to savepoint s');
      };
      await refused({ name: ' ', phone: '97 004 61 03' }, /Ismini yozing/);
      await refused({ name: 'Aziz', phone: '97 004' }, /Raqamni to‘liq yozing/);
      await refused({ name: 'Aziz', phone: '97 004 61 02' }, /asosiy raqami/);
      const k = await save({ name: ' Aziz, eri ', phone: '97 004 61 03' });
      expect(await list()).toEqual([{ name: 'Aziz, eri', phone_e164: '+998970046103' }]);
      await refused({ name: 'Boshqa', phone: '+998 97 004-61-03' }, /Bu raqam qo‘shilgan/);
      // Saving the same contact again is a change, not a duplicate of itself.
      expect(await save({ id: k, name: 'Aziz aka', phone: '97 004 61 03' })).toBe(k);
      expect(await list()).toEqual([{ name: 'Aziz aka', phone_e164: '+998970046103' }]);
      // A lead is found by the contact's number too.
      expect(await tx.q('select public.find_leads_by_phone($1) as id', ['97 004 61 03'])).toEqual([{ id }]);
      await tx.q('select public.delete_contact($1, $2)', [id, k]);
      expect(await list()).toEqual([]);
      // Who changed contacts stays in the history, without the number itself.
      const log = await tx.q<{ data: { contact: string; action: string } }>(
        `select data from public.v_lead_events where lead_id = $1 and data ? 'contact' order by id`,
        [id],
      );
      expect(log.map((e) => e.data.action)).toEqual(['added', 'changed', 'removed']);
      expect(JSON.stringify(log)).not.toContain('6103');
    });
  });

  it('is closed to an operator who does not have the lead', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Kontakt begona', '97 004 61 04');
      await tx.q('select public.save_contact($1, $2)', [id, { name: 'Aziz', phone: '97 004 61 05' }]);
      await as(tx, DEMO_USERS.operator2);
      expect(await tx.q('select id from public.customer_contacts')).toEqual([]);
      await expect(
        tx.q('select public.save_contact($1, $2)', [id, { name: 'X', phone: '97 004 61 06' }]),
      ).rejects.toThrow(/NOT_FOUND/);
    });
  });

  it('a call with the contact goes to the client’s history and does not mark "Ko‘tarmadi"', async () => {
    await asOwner(db, async (tx) => {
      await tx.q(`update public.users set sip_ext = '101' where id = $1`, [DEMO_USERS.operator]);
      await as(tx, DEMO_USERS.operator);
      const id = await newLead(tx, 'Kontakt qo‘ng‘iroq', '97 004 61 07');
      await tx.q('select public.save_contact($1, $2)', [id, { name: 'Aziz, eri', phone: '97 004 61 08' }]);
      const r = await one<{ lead_id: string; auto_no_answer: boolean }>(tx, 'select public.log_call($1) as r', [
        { call_id: 'u31-1', ext: '101', phone: '+998970046108', status: 'no_answer', duration: 0 },
      ]);
      expect(r).toMatchObject({ lead_id: id, auto_no_answer: false });
      const [e] = await tx.q<{ data: Record<string, unknown> }>(
        `select data from public.v_lead_events where lead_id = $1 and kind = 'call'`,
        [id],
      );
      expect(e!.data).toMatchObject({ contact: 'Aziz, eri', call_id: 'u31-1', status: 'no_answer' });
      expect(await one(tx, 'select stage as r from public.leads where id = $1', [id])).toBe('new');
    });
  });
});

describe('mentions, replies and "Chat"', () => {
  const note = (tx: Tx, lead: string, text: string, p: object = {}) =>
    one<number>(tx, 'select public.add_note($1, $2, $3) as r', [lead, text, p]);
  // The demo card (Madina Karimova) has its own talk: only the clients of these tests count here.
  const chat = (tx: Tx) =>
    tx.q<{
      lead_id: string;
      customer: string;
      event_id: number;
      unread: boolean;
      note: string;
      my_reply: string | null;
    }>(`select * from public.my_chat(30) where customer <> 'Madina Karimova'`);

  it('add_note still works with two arguments and returns the new note', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Izoh sinov', '97 004 62 01');
      const n = await one<number>(tx, 'select public.add_note($1, $2) as r', [id, 'Oddiy izoh']);
      expect(await one(tx, 'select note as r from public.v_lead_events where id = $1', [n])).toBe('Oddiy izoh');
    });
  });

  it('a mentioned colleague gets it in "Chat", can open that card and answer, but cannot change the client', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Belgilash sinov', '97 004 62 02');
      const other = await newLead(tx, 'Boshqa mijoz', '97 004 62 03');
      const q = await note(tx, id, '@Kamola eri telefon qilsa, menga ulang.', {
        mentions: [{ id: DEMO_USERS.operator2, tag: 'Kamola' }],
      });

      await as(tx, DEMO_USERS.operator2);
      const [t] = await chat(tx);
      expect(t).toMatchObject({ lead_id: id, customer: 'Belgilash sinov', event_id: q, unread: true, my_reply: null });
      // Her own lists stay clean: the client appears only when this card is being opened.
      expect(await seen(tx, id)).toBe(false);
      await openCard(tx, id);
      expect(await seen(tx, id)).toBe(true);
      expect(await tx.q('select id from public.lead_events where lead_id = $1 and id = $2', [id, q])).toHaveLength(1);
      await tx.exec('savepoint s');
      for (const [sql, params] of [
        ['select public.change_stage($1, $2, $3)', [id, 'no_answer', {}]],
        ['select public.update_lead($1, $2)', [id, { full_name: 'Yangi ism' }]],
        [
          'select public.create_task($1)',
          [{ lead_id: id, title: 'X', due_at: new Date(Date.now() + 9e5).toISOString() }],
        ],
        ['select public.save_contact($1, $2)', [id, { name: 'X', phone: '97 004 62 09' }]],
      ] as const) {
        await expect(tx.q(sql, [...params])).rejects.toThrow(/NOT_FOUND/);
        await tx.exec('rollback to savepoint s');
      }

      const a = await note(tx, id, 'Xo‘p, ulayman.', { reply_to: q });
      await tx.q('select public.mark_chat_read($1)', [id]);
      expect((await chat(tx))[0]).toMatchObject({ unread: false, my_reply: 'Xo‘p, ulayman.' });

      // Asking to open a client she was not invited to gives nothing.
      await openCard(tx, other);
      expect(await seen(tx, other)).toBe(false);

      // The answer reaches the author of the note without a mention.
      await as(tx, DEMO_USERS.operator);
      const [mine] = await chat(tx);
      expect(mine).toMatchObject({ lead_id: id, event_id: a, unread: true, note: 'Xo‘p, ulayman.' });
      const [e] = await tx.q('select reply_to, actor_name, actor_role from public.v_lead_events where id = $1', [a]);
      expect(e).toEqual({ reply_to: q, actor_name: 'Kamola Nazarova', actor_role: 'operator' });
    });
  });

  it('nobody can write to a card they were not invited to, and a reply stays inside its card', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Yopiq sinov', '97 004 62 04');
      const other = await newLead(tx, 'Yopiq sinov 2', '97 004 62 05');
      const q = await note(tx, id, 'Izoh');
      await tx.exec('savepoint s');
      await expect(note(tx, other, 'Javob', { reply_to: q })).rejects.toThrow(/NOT_FOUND/);
      await tx.exec('rollback to savepoint s');
      await as(tx, DEMO_USERS.operator2);
      await openCard(tx, id);
      await expect(note(tx, id, 'Salom')).rejects.toThrow(/NOT_FOUND/);
    });
  });

  it('a mention must stand in the text, must be an active colleague, and never comes from oneself', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const id = await newLead(tx, 'Belgi sinov', '97 004 62 06');
      await note(tx, id, 'Matnda belgi yo‘q', { mentions: [{ id: DEMO_USERS.operator2, tag: 'Kamola' }] });
      await note(tx, id, '@Dilnoza o‘zimga', { mentions: [{ id: DEMO_USERS.operator, tag: 'Dilnoza' }] });
      expect(await chat(tx)).toEqual([]);
      await as(tx, DEMO_USERS.operator2);
      expect(await chat(tx)).toEqual([]);
    });
  });

  it('the staff list for "@" has every active colleague with the role and the ROP of their room, and no login', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const staff = await tx.q<Record<string, unknown>>('select * from public.staff_list()');
      expect(staff).toHaveLength(4);
      expect(staff.find((s) => s.id === DEMO_USERS.operator2)).toEqual({
        id: DEMO_USERS.operator2,
        name: 'Kamola Nazarova',
        role: 'operator',
        rop: 'Bobur Aliyev',
        my_room: true,
      });
      expect(staff.find((s) => s.id === DEMO_USERS.admin)).toMatchObject({ role: 'admin', my_room: false });
    });
  });
});
