import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

/** 18.5 (B4.5): the same application sent twice counts once; a client who really applies again is not lost. */
let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

type J = Record<string, unknown>;
const PHONE = '+998971112233';
const send = async (tx: Tx, p: J = {}, source = 'demo-website') =>
  (
    await tx.q<{ r: J }>('select public.ingest_lead($1, $2) as r', [
      source,
      { full_name: 'Ali', phone: PHONE, product: null, region: null, address: null, note: 'Narxi?', ...p },
    ])
  )[0]!.r;
/** Time passes for the received applications (inside one transaction now() stands still). */
const wait = (tx: Tx, by: string) =>
  tx.q('update app_private.inbound_applications set created_at = created_at - $1::interval', [by]);
/** The operator has talked to the client: the next call is in 5 days. */
const plan = (tx: Tx) =>
  tx.q(
    `update public.tasks set due_at = now() + interval '5 days'
     where lead_id in (select id from public.leads where customer_id = (select id from public.customers where phone_e164 = $1))`,
    [PHONE],
  );
const close = (tx: Tx, id: unknown, stage: string, reason: string | null) =>
  tx.q(
    `update public.leads set stage = $2::text::public.lead_stage, lost_reason = $3::text::public.lost_reason, closed_at = now()
     where id = $1`,
    [id, stage, reason],
  );
/** What the CRM holds on this client. */
const state = async (tx: Tx, phone = PHONE) =>
  (
    await tx.q<{ leads: number; repeats: number; called: boolean }>(
      `with l as (select l.id from public.leads l join public.customers c on c.id = l.customer_id where c.phone_e164 = $1)
       select (select count(*)::int from l) as leads,
         (select count(*)::int from public.lead_events where kind = 'repeat' and lead_id in (select id from l)) as repeats,
         exists (select 1 from public.tasks where done_at is null and canceled_at is null and due_at <= now()
           and lead_id in (select id from l)) as called`,
      [phone],
    )
  )[0]!;

describe('the application has its own number', () => {
  it('sent again at any time: no record, the planned call stays', async () => {
    await asOwner(db, async (tx) => {
      expect(await send(tx, { external_id: 'fb-1' })).toMatchObject({ duplicate: false });
      await plan(tx);
      for (const passed of ['1 minute', '1 year']) {
        await wait(tx, passed);
        expect(await send(tx, { external_id: 'fb-1' })).toEqual({ duplicate: true, repeat: true });
        expect(await state(tx)).toEqual({ leads: 1, repeats: 0, called: false });
      }
    });
  });

  it.each([
    ['refused', 'expensive'],
    ['invalid', 'wrong_number'],
    ['confirmed', null],
  ])('sent again after the card is closed (%s): no new lead', async (stage, reason) => {
    await asOwner(db, async (tx) => {
      const { id } = await send(tx, { external_id: 'fb-1' });
      await close(tx, id, stage, reason);
      await wait(tx, '1 month');
      await send(tx, { external_id: 'fb-1' });
      expect(await state(tx)).toMatchObject({ leads: 1, repeats: 0 });
      // The client comes back with a new application: a new lead, as before.
      expect(await send(tx, { external_id: 'fb-2' })).toMatchObject({ duplicate: false, repeat: true });
      expect(await state(tx)).toMatchObject({ leads: 2 });
    });
  });

  it('a new application of the same client is written on the card and called today (18.4)', async () => {
    await asOwner(db, async (tx) => {
      await send(tx, { external_id: 'fb-1' });
      await plan(tx);
      await wait(tx, '1 day');
      await send(tx, { external_id: 'fb-2' });
      expect(await state(tx)).toEqual({ leads: 1, repeats: 1, called: true });
    });
  });

  it('one number for everybody (a wrong setting) loses nobody: neither another client nor one who comes back', async () => {
    await asOwner(db, async (tx) => {
      const other = '+998971112244';
      const { id } = await send(tx, { external_id: 'forma' });
      expect(await send(tx, { external_id: 'forma', phone: other })).toMatchObject({ duplicate: false });
      expect(await state(tx, other)).toMatchObject({ leads: 1 });
      await close(tx, id, 'refused', 'expensive');
      await wait(tx, '1 month');
      expect(await send(tx, { external_id: 'forma' })).toMatchObject({ duplicate: false, repeat: true });
      expect(await state(tx)).toMatchObject({ leads: 2 });
    });
  });

  it('the number belongs to its source', async () => {
    await asOwner(db, async (tx) => {
      await send(tx, { external_id: '7' });
      await send(tx, { external_id: '7' }, 'demo-telegram');
      expect(await state(tx)).toMatchObject({ leads: 1, repeats: 1 });
    });
  });

  it('an application that was not accepted is not remembered', async () => {
    await asOwner(db, async (tx) => {
      await tx.exec('savepoint s');
      await expect(
        send(tx, { external_id: 'fb-1', product_id: '00000000-0000-4000-8000-00000000dead' }),
      ).rejects.toThrow('BAD_PRODUCT');
      await tx.exec('rollback to savepoint s');
      expect(await send(tx, { external_id: 'fb-1' })).toMatchObject({ duplicate: false });
    });
  });

  it('what was ignored is counted, so a wrong setting can be found', async () => {
    await asOwner(db, async (tx) => {
      await send(tx, { external_id: 'fb-1' });
      await send(tx, { external_id: 'fb-1' });
      await wait(tx, '1 day');
      await send(tx, { external_id: 'fb-1' });
      expect(
        await tx.q('select external_id, ignored, ignored_at = now() as today from app_private.inbound_applications'),
      ).toEqual([{ external_id: 'fb-1', ignored: 2, today: true }]);
    });
  });
});

describe('a double click', () => {
  it('without a number: the same form within 10 minutes counts once, later it is a new application', async () => {
    await asOwner(db, async (tx) => {
      await send(tx);
      await plan(tx);
      await wait(tx, '9 minutes');
      // The phone is compared as a number, however it is typed.
      await send(tx, { phone: '97 111 22 33' });
      expect(await state(tx)).toEqual({ leads: 1, repeats: 0, called: false });
      // The ignored one does not start the 10 minutes again.
      await wait(tx, '2 minutes');
      await send(tx);
      expect(await state(tx)).toEqual({ leads: 1, repeats: 1, called: true });
    });
  });

  it('any other answer in the form makes it a new application at once', async () => {
    await asOwner(db, async (tx) => {
      await send(tx);
      await send(tx, { note: 'Yetkazish bormi?' });
      await send(tx, { note: 'Yetkazish bormi?', address: 'Registon 1' });
      expect(await state(tx)).toMatchObject({ leads: 1, repeats: 2 });
    });
  });

  it('another form of the same source is another application', async () => {
    await asOwner(db, async (tx) => {
      await send(tx, { form: 'digest of the form “Sedana”' });
      await send(tx, { form: 'digest of the form “Kids”' });
      expect(await state(tx)).toMatchObject({ leads: 1, repeats: 1 });
    });
  });

  it('the operator has already closed the card: the client who applies again is not a double click', async () => {
    await asOwner(db, async (tx) => {
      const { id } = await send(tx, { external_id: 'fb-1' });
      await close(tx, id, 'refused', 'expensive');
      await wait(tx, '8 minutes');
      expect(await send(tx, { external_id: 'fb-2' })).toMatchObject({ duplicate: false, repeat: true });
      expect(await state(tx)).toMatchObject({ leads: 2 });
    });
  });

  it('two numbers from one double click: once, and neither counts when it is sent again', async () => {
    await asOwner(db, async (tx) => {
      await send(tx, { external_id: '1:1' });
      await send(tx, { external_id: '1:2' });
      await wait(tx, '1 month');
      await send(tx, { external_id: '1:1' });
      await send(tx, { external_id: '1:2' });
      expect(await state(tx)).toMatchObject({ leads: 1, repeats: 0 });
    });
  });
});

it('no user can read the received applications or send one past the webhook', async () => {
  for (const uid of [DEMO_USERS.operator, DEMO_USERS.rop, DEMO_USERS.admin])
    for (const sql of [
      'select * from app_private.inbound_applications',
      `select public.ingest_lead('demo-website', '{"full_name":"A","phone":"971112233"}')`,
    ])
      await expect(asUser(db, uid, (tx) => tx.q(sql))).rejects.toThrow(/permission denied/);
});
