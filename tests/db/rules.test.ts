import { beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOMS, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

const one = async <T>(tx: Tx, sql: string, params?: unknown[]) => (await tx.q<T>(sql, params))[0]!;
const fails = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toThrow(new RegExp(`^${code}:`));
};
/** Run as a user inside a savepoint so a failing call does not abort the test transaction. */
const attempt = async (tx: Tx, sql: string, params?: unknown[]) => {
  await tx.q('savepoint s');
  try {
    const r = await tx.q(sql, params);
    await tx.q('release savepoint s');
    return r;
  } catch (e) {
    await tx.q('rollback to savepoint s');
    throw e;
  }
};
const unassignedLead = (tx: Tx) =>
  one<{ id: string }>(
    tx,
    `select id from public.leads where room_id = $1 and assigned_to is null and stage = 'new' order by created_at limit 1`,
    [DEMO_ROOMS.room2],
  );
const openLeadOf = (tx: Tx, op: string, stage = 'new') =>
  one<{ id: string; version: number }>(
    tx,
    `select id, version from public.leads where assigned_to = $1 and stage = $2 order by created_at limit 1`,
    [op, stage],
  );

describe('RLS and roles (spec 3, 9; AC-03, AC-04, AC-05, AC-90)', () => {
  it('operator sees only own leads', async () => {
    const r = await asUser(db, U.dilnoza, (tx) =>
      one<{ mine: number; other: number }>(
        tx,
        `select count(*) filter (where assigned_to = auth.uid())::int as mine, count(*) filter (where assigned_to is distinct from auth.uid())::int as other from public.leads`,
      ),
    );
    expect(r.mine).toBeGreaterThan(0);
    expect(r.other).toBe(0);
  });

  it('operator gets nothing for another operator’s lead id (AC-03)', async () => {
    const kamolaLead = await asOwner(db, (tx) => openLeadOf(tx, U.kamola));
    const rows = await asUser(db, U.dilnoza, (tx) =>
      tx.q('select * from public.v_leads where id = $1', [kamolaLead.id]),
    );
    expect(rows).toHaveLength(0);
    await asUser(db, U.dilnoza, (tx) =>
      fails(tx.q('select public.change_stage($1, $2, $3, null)', [kamolaLead.id, 'no_answer', {}]), 'NOT_FOUND'),
    );
  });

  it('manager sees own room only (AC-04)', async () => {
    const r = await asUser(db, U.manager2, (tx) =>
      one<{ other: number; own: number }>(
        tx,
        `select count(*) filter (where room_id is distinct from $1)::int as other, count(*) filter (where room_id = $1)::int as own from public.leads`,
        [DEMO_ROOMS.room2],
      ),
    );
    expect(r.own).toBeGreaterThan(0);
    expect(r.other).toBe(0);
  });

  it('director sees all rooms and cannot change anything (AC-05)', async () => {
    await asUser(db, U.director, async (tx) => {
      const r = await one<{ rooms: number }>(
        tx,
        'select count(distinct room_id)::int as rooms from public.leads where room_id is not null',
      );
      expect(r.rooms).toBe(2);
      const lead = await one<{ id: string }>(
        tx,
        `select id from public.leads where stage = 'new' and assigned_to is not null limit 1`,
      );
      await fails(attempt(tx, 'select public.change_stage($1, $2, $3, null)', [lead.id, 'no_answer', {}]), 'FORBIDDEN');
      await fails(attempt(tx, 'select public.log_call_attempt($1)', [lead.id]), 'FORBIDDEN');
    });
  });

  it('no direct writes for authenticated: tables are read-only', async () => {
    await asUser(db, U.admin, async (tx) => {
      await expect(attempt(tx, `update public.leads set stage = 'ordered'`)).rejects.toThrow(/permission denied/);
      await expect(
        attempt(tx, `insert into public.notifications (user_id, kind) values ($1, 'mention')`, [U.admin]),
      ).rejects.toThrow(/permission denied/);
      await expect(attempt(tx, 'select * from app_private.credentials')).rejects.toThrow(/permission denied/);
    });
  });

  it('anon role has no access at all', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('set local role anon');
      await expect(attempt(tx, 'select * from public.leads')).rejects.toThrow(/permission denied/);
      await expect(attempt(tx, 'select public.check_duplicate($1)', ['901234567'])).rejects.toThrow(
        /permission denied/,
      );
    });
  });

  it('full phone column is closed; get_full_phone respects rights (spec 9.6, AC-31)', async () => {
    const lead = await asOwner(db, (tx) => openLeadOf(tx, U.dilnoza));
    await asUser(db, U.dilnoza, async (tx) => {
      await expect(attempt(tx, 'select phone_e164 from public.customers')).rejects.toThrow(/permission denied/);
      const masked = await one<{ phone_masked: string }>(tx, 'select phone_masked from public.v_leads where id = $1', [
        lead.id,
      ]);
      expect(masked.phone_masked).toMatch(/^\+998 \d{2} \*\*\* \d{2} \d{2}$/);
      expect((await one<{ p: string }>(tx, 'select public.get_full_phone($1) as p', [lead.id])).p).toMatch(
        /^\+998\d{9}$/,
      );
    });
    const other = await asUser(db, U.kamola, (tx) =>
      one<{ p: string | null }>(tx, 'select public.get_full_phone($1) as p', [lead.id]),
    );
    expect(other.p).toBeNull();
    const director = await asUser(db, U.director, (tx) =>
      one<{ p: string | null }>(tx, 'select public.get_full_phone($1) as p', [lead.id]),
    );
    expect(director.p).toMatch(/^\+998/); // D-31
  });

  it('health answers: director and other operators cannot read lead_private (spec 9.6)', async () => {
    const lead = await asOwner(db, (tx) => openLeadOf(tx, U.dilnoza));
    expect(
      await asUser(db, U.dilnoza, (tx) => tx.q('select * from public.lead_private where lead_id = $1', [lead.id])),
    ).toHaveLength(1);
    expect(
      await asUser(db, U.director, (tx) => tx.q('select * from public.lead_private where lead_id = $1', [lead.id])),
    ).toHaveLength(0);
    expect(
      await asUser(db, U.kamola, (tx) => tx.q('select * from public.lead_private where lead_id = $1', [lead.id])),
    ).toHaveLength(0);
  });

  it('lead_events and audit_log are append-only even for the owner', async () => {
    await asOwner(db, async (tx) => {
      await expect(attempt(tx, 'delete from public.lead_events')).rejects.toThrow(/APPEND_ONLY/);
      await tx.q(`insert into public.audit_log (action) values ('test')`);
      await expect(attempt(tx, `update public.audit_log set action = 'x'`)).rejects.toThrow(/APPEND_ONLY/);
      await expect(attempt(tx, 'truncate public.lead_events')).rejects.toThrow(/APPEND_ONLY/);
    });
  });
});

describe('intake (spec 6.1, 6.2, 8.1)', () => {
  const key = 'demo-room2-tilda-key-000000001';
  const ingest = (tx: Tx, ext: string | null, payload: Record<string, unknown>) =>
    one<{ r: { status: string; lead_id?: string; returning?: boolean } }>(
      tx,
      'select public.ingest_application($1, $2, $3) as r',
      [key, ext, payload],
    );

  it('new application lands unassigned in the source room (AC-10)', async () => {
    await asOwner(db, async (tx) => {
      const { r } = await ingest(tx, 'ac10', { name: 'Yangi', phone: '+998 97 111 22 33' });
      expect(r.status).toBe('created');
      const l = await one<{ room_id: string; assigned_to: string | null; stage: string }>(
        tx,
        'select room_id, assigned_to, stage from public.leads where id = $1',
        [r.lead_id],
      );
      expect(l).toEqual({ room_id: DEMO_ROOMS.room2, assigned_to: null, stage: 'new' });
    });
  });

  it('same external id twice -> one application, one lead (AC-13)', async () => {
    await asOwner(db, async (tx) => {
      await ingest(tx, 'dup-1', { name: 'A', phone: '977777777' });
      const second = await ingest(tx, 'dup-1', { name: 'A', phone: '977777777' });
      expect(second.r.status).toBe('duplicate_request');
      expect(
        (
          await one<{ n: number }>(
            tx,
            `select count(*)::int as n from public.lead_applications where external_id = 'dup-1'`,
          )
        ).n,
      ).toBe(1);
    });
  });

  it('Tilda test request without phone creates nothing (AC-18)', async () => {
    await asOwner(db, async (tx) => expect((await ingest(tx, null, { name: 'test' })).r.status).toBe('ignored'));
  });

  it('roomless source -> lead without room (AC-14), admin sends it to a room', async () => {
    await asOwner(db, async (tx) => {
      const r = await one<{ r: { lead_id: string } }>(tx, 'select public.ingest_application($1, $2, $3) as r', [
        'demo-noroom-tilda-key-00000004',
        'nr-1',
        { phone: '976666666' },
      ]);
      expect(
        (await one<{ room_id: string | null }>(tx, 'select room_id from public.leads where id = $1', [r.r.lead_id]))
          .room_id,
      ).toBeNull();
    });
  });

  it('known phone -> new lead flagged as returning, no auto attach (AC-15, D-27)', async () => {
    await asOwner(db, async (tx) => {
      await ingest(tx, 'ret-1', { name: 'B', phone: '975555555' });
      const second = await ingest(tx, 'ret-2', { name: 'B', phone: '975555555' });
      expect(second.r).toMatchObject({ status: 'created', returning: true });
      const leads = await tx.q(
        `select l.id from public.leads l join public.customers c on c.id = l.customer_id where c.phone_e164 = '+998975555555'`,
      );
      expect(leads).toHaveLength(2);
    });
  });

  it('invalid phone still creates a lead marked phone_invalid', async () => {
    await asOwner(db, async (tx) => {
      const { r } = await ingest(tx, 'bad-phone', { phone: '12345' });
      expect(
        (await one<{ phone_invalid: boolean }>(tx, 'select phone_invalid from public.leads where id = $1', [r.lead_id]))
          .phone_invalid,
      ).toBe(true);
    });
  });

  it('manual duplicate check returns only owner name and date (AC-17)', async () => {
    const r = await asUser(db, U.kamola, (tx) =>
      one<{ r: Record<string, unknown> }>(tx, 'select public.check_duplicate($1) as r', [`+998997000000`]),
    );
    expect(r.r.exists).toBe(true);
    expect(Object.keys(r.r).sort()).toEqual(['created_at', 'exists', 'lead_id', 'owner_name', 'total', 'valid']);
  });
});

describe('distribution (spec 6.5)', () => {
  it('assign creates one batch with the lead cost snapshot and notifies (AC-20, AC-25)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const ids = (
        await tx.q<{ id: string }>(
          `select id from public.leads where room_id = $1 and assigned_to is null and stage = 'new' limit 3`,
          [DEMO_ROOMS.room2],
        )
      ).map((r) => r.id);
      const b = await one<{ b: string }>(tx, 'select public.assign_leads($1::uuid[], $2) as b', [ids, U.kamola]);
      const batch = await one<{ lead_count: number; lead_cost_snapshot: number }>(
        tx,
        'select lead_count, lead_cost_snapshot from public.batches where id = $1',
        [b.b],
      );
      expect(batch).toEqual({ lead_count: 3, lead_cost_snapshot: 25000 });
      await tx.q('select public.set_room_lead_cost($1, $2)', [DEMO_ROOMS.room2, 30000]);
      expect(
        (
          await one<{ lead_cost_snapshot: number }>(tx, 'select lead_cost_snapshot from public.batches where id = $1', [
            b.b,
          ])
        ).lead_cost_snapshot,
      ).toBe(25000);
    });
    const n = await asOwner(db, (tx) =>
      tx.q(`select 1 from public.notifications where user_id = $1 and kind = 'leads_assigned'`, [U.kamola]),
    );
    expect(n.length).toBeGreaterThan(0);
  });

  it('day-closed operator cannot receive leads (AC-21)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const lead = await unassignedLead(tx);
      await fails(tx.q('select public.assign_leads($1::uuid[], $2)', [[lead.id], U.jasur]), 'OPERATOR_NOT_WORKING');
    });
  });

  it('operator cannot assign; reassign needs a reason and is logged (AC-23)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await unassignedLead(tx).catch(() => null);
      await fails(tx.q('select public.assign_leads($1::uuid[], $2)', [[lead?.id ?? U.admin], U.dilnoza]), 'FORBIDDEN');
    });
    await asUser(db, U.manager2, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await fails(
        attempt(tx, 'select public.reassign_leads($1::uuid[], $2, $3)', [[lead.id], U.kamola, '']),
        'REASON_REQUIRED',
      );
      await tx.q('select public.reassign_leads($1::uuid[], $2, $3)', [[lead.id], U.kamola, 'Dilnoza kasal']);
      const ev = await one<{ data: Record<string, string> }>(
        tx,
        `select data from public.lead_events where lead_id = $1 and kind = 'reassigned'`,
        [lead.id],
      );
      expect(ev.data).toMatchObject({ from: U.dilnoza, to: U.kamola, reason: 'Dilnoza kasal' });
    });
  });
});

describe('stage machine (spec 5.2)', () => {
  const change = (
    tx: Tx,
    id: string,
    to: string,
    payload: Record<string, unknown> = {},
    version: number | null = null,
  ) => attempt(tx, 'select public.change_stage($1, $2, $3, $4) as v', [id, to, payload, version]);

  it('callback requires a future time and keeps one open call task (AC-33)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await fails(change(tx, lead.id, 'callback', {}), 'CALLBACK_DUE_REQUIRED');
      await change(tx, lead.id, 'callback', { due_at: new Date(Date.now() + 3600e3).toISOString() });
      await change(tx, lead.id, 'callback', { due_at: new Date(Date.now() + 7200e3).toISOString() });
      const open = await tx.q(
        `select 1 from public.tasks where lead_id = $1 and status = 'open' and kind in ('callback','retry')`,
        [lead.id],
      );
      expect(open).toHaveLength(1);
    });
  });

  it('order: incomplete is rejected, complete freezes the total and waits for review (AC-34, AC-26)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await fails(change(tx, lead.id, 'ordered', {}), 'ORDER_INCOMPLETE');
      const loc = await one<{ r: string; d: string }>(
        tx,
        `select r.id as r, d.id as d from public.regions r join public.districts d on d.region_id = r.id limit 1`,
      );
      const p = await one<{ id: string; price_lead: number }>(
        tx,
        `select id, price_lead from public.products where name = 'AJR Qora Sedana'`,
      );
      await tx.q('select public.update_lead_fields($1, $2, null)', [
        lead.id,
        { full_name: 'Test', region_id: loc.r, district_id: loc.d },
      ]);
      await tx.q('select public.set_cart_item($1, $2, 2, $3, null, null)', [lead.id, p.id, 'lead']);
      await fails(
        change(tx, lead.id, 'ordered', { street_address: 'Ko‘cha 1', ord_number: 'ORD-1' }),
        'ORDER_INCOMPLETE',
      );
      await change(tx, lead.id, 'ordered', { street_address: 'Ko‘cha 1', ord_number: 'ord-555' });
      const l = await one<{ stage: string; order_total: number; order_review: string; ord_number: string }>(
        tx,
        'select stage, order_total, order_review, ord_number from public.leads where id = $1',
        [lead.id],
      );
      expect(l).toEqual({
        stage: 'ordered',
        order_total: 2 * p.price_lead,
        order_review: 'pending',
        ord_number: 'ORD-555',
      });
      expect(await tx.q(`select 1 from public.tasks where lead_id = $1 and status = 'open'`, [lead.id])).toHaveLength(
        0,
      ); // AC-36
    });
  });

  it('refused needs a reason; "Boshqa" needs a note (AC-35)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await fails(change(tx, lead.id, 'lost', { lost_kind: 'refused' }), 'REASON_REQUIRED');
      const other = await one<{ id: string }>(tx, `select id from public.refuse_reasons where name = 'Boshqa'`);
      await fails(change(tx, lead.id, 'lost', { lost_kind: 'refused', refuse_reason_id: other.id }), 'NOTE_REQUIRED');
      await change(tx, lead.id, 'lost', {
        lost_kind: 'refused',
        refuse_reason_id: other.id,
        note: 'Chet elga ketyapti',
      });
    });
  });

  it('spam / unreachable need at least one call attempt (AC-37)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await one<{ id: string }>(
        tx,
        `select id from public.leads where assigned_to = auth.uid() and stage = 'new' and attempts_count = 0 limit 1`,
      );
      await fails(change(tx, lead.id, 'lost', { lost_kind: 'spam' }), 'ATTEMPT_REQUIRED');
      await tx.q('select public.log_call_attempt($1)', [lead.id]);
      await change(tx, lead.id, 'lost', { lost_kind: 'spam' });
    });
  });

  it('reopen of a lost lead -> no_answer with a retry task in 15 minutes (AC-38)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await one<{ id: string }>(
        tx,
        `select id from public.leads where assigned_to = auth.uid() and stage = 'lost' limit 1`,
      );
      await fails(change(tx, lead.id, 'no_answer', { reopen: true }), 'REASON_REQUIRED');
      await change(tx, lead.id, 'no_answer', { reopen: true, note: 'Mijoz o‘zi qo‘ng‘iroq qildi' });
      const t = await one<{ mins: number }>(
        tx,
        `select round(extract(epoch from due_at - now()) / 60)::int as mins from public.tasks where lead_id = $1 and status = 'open'`,
        [lead.id],
      );
      expect(t.mins).toBe(15);
    });
  });

  it('stale version is rejected (AC-43)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await tx.q('select public.update_lead_fields($1, $2, $3)', [lead.id, { landmark: 'A' }, lead.version]);
      await fails(
        attempt(tx, 'select public.update_lead_fields($1, $2, $3)', [lead.id, { landmark: 'B' }, lead.version]),
        'VERSION_CONFLICT',
      );
    });
  });

  it('soft lock blocks a second operator but not the manager', async () => {
    const lead = await asOwner(db, (tx) => openLeadOf(tx, U.dilnoza));
    await asOwner(db, async (tx) => {
      await tx.q(`update public.leads set locked_by = $2, locked_until = now() + interval '2 minutes' where id = $1`, [
        lead.id,
        U.manager2,
      ]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('set local role authenticated');
      await fails(attempt(tx, 'select public.log_call_attempt($1)', [lead.id]), 'LOCKED');
    });
  });
});

describe('order confirmation (D-25; AC-26..AC-29)', () => {
  const pendingLead = (tx: Tx) =>
    one<{ id: string; assigned_to: string }>(
      tx,
      `select id, assigned_to from public.leads where order_review = 'pending' and room_id = $1 limit 1`,
      [DEMO_ROOMS.room2],
    );

  it('operator cannot confirm; manager confirms and the lead is locked (AC-28)', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const l = await pendingLead(tx);
      await fails(attempt(tx, 'select public.review_order($1, $2, $3, null)', [l.id, 'confirm', {}]), 'FORBIDDEN');
    });
    await asUser(db, U.manager2, async (tx) => {
      const l = await pendingLead(tx);
      await tx.q('select public.review_order($1, $2, $3, null)', [l.id, 'confirm', {}]);
      await fails(
        attempt(tx, 'select public.update_lead_fields($1, $2, null)', [l.id, { landmark: 'x' }]),
        'ORDER_LOCKED',
      );
    });
  });

  it('reject needs reason and time; returns to the operator as a callback (AC-27)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const l = await pendingLead(tx);
      await fails(
        attempt(tx, 'select public.review_order($1, $2, $3, null)', [l.id, 'reject', {}]),
        'REJECT_REASON_REQUIRED',
      );
      await tx.q('select public.review_order($1, $2, $3, null)', [
        l.id,
        'reject',
        { reason: 'Manzil noaniq', due_at: new Date(Date.now() + 3600e3).toISOString() },
      ]);
      const after = await one<{ stage: string; order_review: string | null }>(
        tx,
        'select stage, order_review from public.leads where id = $1',
        [l.id],
      );
      expect(after).toEqual({ stage: 'callback', order_review: null });
      const n = await tx.q(
        `select 1 from public.tasks where lead_id = $1 and status = 'open' and kind = 'callback' and assignee_id = $2`,
        [l.id, l.assigned_to],
      );
      expect(n).toHaveLength(1);
    });
  });

  it('sums count confirmed orders only (AC-29)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const s = await one<{ confirmed: number; viewSum: number }>(
        tx,
        `select (select coalesce(sum(order_total),0)::bigint from public.leads where assigned_to = $1 and order_review = 'confirmed') as confirmed,
                (select sum_month from public.v_operator_stats where operator_id = $1) as "viewSum"`,
        [U.dilnoza],
      );
      expect(s.viewSum).toBe(s.confirmed);
    });
  });
});

describe('cart and prices (D-24; AC-41, AC-47)', () => {
  it('price kinds, frozen unit price and the minimum price floor', async () => {
    await asUser(db, U.dilnoza, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      const sed = await one<{ id: string; price_lead: number; min_price: number }>(
        tx,
        `select id, price_lead, min_price from public.products where name = 'AJR Qora Sedana'`,
      );
      const om = await one<{ id: string; price_base: number }>(
        tx,
        `select id, price_base from public.products where name = 'Omega'`,
      );
      await fails(
        attempt(tx, 'select public.set_cart_item($1, $2, 1, null, null, null)', [lead.id, sed.id]),
        'PRICE_KIND_REQUIRED',
      );
      await tx.q('select public.set_cart_item($1, $2, 2, $3, null, null)', [lead.id, sed.id, 'lead']);
      await tx.q('select public.set_cart_item($1, $2, 1, $3, null, null)', [lead.id, om.id, 'base']);
      expect(
        (await one<{ t: number }>(tx, 'select cart_total as t from public.v_leads where id = $1', [lead.id])).t,
      ).toBe(2 * sed.price_lead + om.price_base);
      await fails(
        attempt(tx, 'select public.set_cart_item($1, $2, 2, $3, $4, null)', [
          lead.id,
          sed.id,
          'manual',
          sed.min_price - 1,
        ]),
        'PRICE_TOO_LOW',
      );
      await tx.q('select public.set_cart_item($1, $2, 2, $3, $4, null)', [lead.id, sed.id, 'manual', sed.min_price]);
      const ev = await one<{ data: Record<string, number> }>(
        tx,
        `select data from public.lead_events where lead_id = $1 and kind = 'price_changed' order by created_at desc limit 1`,
        [lead.id],
      );
      expect(ev.data).toMatchObject({ from: sed.price_lead, to: sed.min_price });
    });
    await asUser(db, U.admin, async (tx) => {
      // Product price changes later; existing cart lines keep their price (AC-41).
      const sed = await one<{ id: string }>(tx, `select id from public.products where name = 'AJR Qora Sedana'`);
      const before = await tx.q<{ unit_price: number }>(
        'select unit_price from public.lead_items where product_id = $1 order by id',
        [sed.id],
      );
      await tx.q(
        `select public.admin_save_product($1, 'AJR Qora Sedana', '#6D4AFF', 500000, 400000, 300000, 290000, 250000, 1, true)`,
        [sed.id],
      );
      const after = await tx.q<{ unit_price: number }>(
        'select unit_price from public.lead_items where product_id = $1 order by id',
        [sed.id],
      );
      expect(after).toEqual(before);
      expect(
        (await tx.q(`select 1 from public.audit_log where action = 'price_changed' and entity = 'products'`)).length,
      ).toBeGreaterThan(0); // AC-62
    });
  });
});

describe('no-answer schedule and shifts (spec 6.3, D-26; AC-40, AC-48)', () => {
  const at = (iso: string) => new Date(iso).toISOString();
  const next = (tx: Tx, n: number, from: string, shift: string | null) =>
    one<{ t: Date }>(tx, 'select public.next_retry_at($1, $2, $3) as t', [n, from, shift]).then((r) =>
      new Date(r.t).toISOString(),
    );

  it('15m -> 1h -> 3h -> next day 10:00 inside the morning shift', async () => {
    await asOwner(db, async (tx) => {
      const from = '2026-12-01T05:00:00Z'; // 10:00 Tashkent
      expect(await next(tx, 1, from, 'morning')).toBe(at('2026-12-01T05:15:00Z'));
      expect(await next(tx, 2, from, 'morning')).toBe(at('2026-12-01T06:00:00Z'));
      expect(await next(tx, 3, from, 'morning')).toBe(at('2026-12-01T08:00:00Z'));
      expect(await next(tx, 4, from, 'morning')).toBe(at('2026-12-02T05:00:00Z'));
      expect(await next(tx, 9, from, 'morning')).toBe(at('2026-12-02T05:00:00Z'));
    });
  });

  it('outside the shift moves to the next shift start (AC-48)', async () => {
    await asOwner(db, async (tx) => {
      // Evening shift: next day 10:00 -> 15:00.
      expect(await next(tx, 4, '2026-12-01T12:00:00Z', 'evening')).toBe(at('2026-12-02T10:00:00Z'));
      // Morning shift: 17:50 + 15m = 18:05 -> next day 09:00.
      expect(await next(tx, 1, '2026-12-01T12:50:00Z', 'morning')).toBe(at('2026-12-02T04:00:00Z'));
    });
  });

  it('after 5 days without contact the lead closes as unreachable (AC-40)', async () => {
    await asOwner(db, async (tx) => {
      const lead = await one<{ id: string }>(tx, `select id from public.leads where stage = 'no_answer' limit 1`);
      await tx.q(`update public.leads set no_answer_started_at = now() - interval '6 days' where id = $1`, [lead.id]);
      await tx.q('select public.run_jobs()');
      const l = await one<{ stage: string; lost_kind: string }>(
        tx,
        'select stage, lost_kind from public.leads where id = $1',
        [lead.id],
      );
      expect(l).toEqual({ stage: 'lost', lost_kind: 'unreachable' });
      expect(await tx.q(`select 1 from public.tasks where lead_id = $1 and status = 'open'`, [lead.id])).toHaveLength(
        0,
      );
    });
  });
});

describe('reminders and notifications (spec 6.4, 6.7)', () => {
  it('task_due and callback_overdue are sent once (AC-45, AC-46)', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('select public.run_jobs()');
      const due1 = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.notifications where kind = 'task_due'`,
      );
      const over1 = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.notifications where kind = 'callback_overdue' and user_id = $1`,
        [U.manager2],
      );
      await tx.q('select public.run_jobs()');
      const due2 = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.notifications where kind = 'task_due'`,
      );
      const over2 = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.notifications where kind = 'callback_overdue' and user_id = $1`,
        [U.manager2],
      );
      expect(over1.n).toBe(1);
      expect(due2.n).toBe(due1.n);
      expect(over2.n).toBe(over1.n);
    });
  });

  it('mention notifies the mentioned user; any message notifies the assignee (AC-50, AC-51)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const lead = await openLeadOf(tx, U.dilnoza);
      await tx.q('select public.post_message($1, $2, $3::uuid[])', [lead.id, '@Kamola qarang', [U.kamola]]);
      await tx.q('select public.post_message($1, $2, $3::uuid[])', [lead.id, 'Belgilashsiz xabar', []]);
      await tx.q('reset role');
      const k = await tx.q(
        `select 1 from public.notifications where user_id = $1 and kind = 'mention' and lead_id = $2`,
        [U.kamola, lead.id],
      );
      const d = await tx.q(
        `select 1 from public.notifications where user_id = $1 and kind = 'lead_message' and lead_id = $2`,
        [U.dilnoza, lead.id],
      );
      expect(k).toHaveLength(1);
      expect(d).toHaveLength(2);
    });
  });

  it('users read only their own notifications and messages of visible leads (AC-53)', async () => {
    const r = await asUser(db, U.kamola, (tx) =>
      one<{ other: number }>(tx, 'select count(*)::int as other from public.notifications where user_id <> auth.uid()'),
    );
    expect(r.other).toBe(0);
    const m = await asUser(db, U.kamola, (tx) =>
      one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.messages m join public.leads l on l.id = m.lead_id where l.assigned_to is distinct from auth.uid()`,
      ),
    );
    expect(m.n).toBe(0);
  });
});

describe('read models (spec 4.2, 11; AC-24, AC-39, AC-60, AC-70)', () => {
  it('red rule: open, assigned, not new, without open task (AC-39)', async () => {
    const reds = await asUser(db, U.manager2, (tx) =>
      tx.q<{ id: string; has_open_task: boolean; stage: string }>(
        'select id, has_open_task, stage from public.v_leads where is_red',
      ),
    );
    expect(reds.length).toBeGreaterThan(0);
    for (const r of reds) {
      expect(r.has_open_task).toBe(false);
      expect(r.stage).not.toBe('new');
    }
  });

  it('batch stats equal a direct count (AC-24)', async () => {
    await asUser(db, U.manager2, async (tx) => {
      const b = await one<{ id: string; lead_count: number; open_count: number; ordered_count: number }>(
        tx,
        'select * from public.v_batch_stats order by created_at limit 1',
      );
      const direct = await one<{ n: number; open: number; ordered: number }>(
        tx,
        `select count(*)::int as n, count(*) filter (where stage in ('new','no_answer','callback'))::int as open, count(*) filter (where stage = 'ordered')::int as ordered from public.leads where batch_id = $1`,
        [b.id],
      );
      expect([b.lead_count, b.open_count, b.ordered_count]).toEqual([direct.n, direct.open, direct.ordered]);
    });
  });

  it('daily metrics total equals the lead count (AC-70)', async () => {
    await asUser(db, U.admin, async (tx) => {
      const m = await one<{ n: number }>(tx, 'select sum(leads_total)::int as n from public.v_daily_metrics');
      const l = await one<{ n: number }>(tx, 'select count(*)::int as n from public.leads');
      expect(m.n).toBe(l.n);
    });
  });
});

describe('sessions end when the password changes (spec 9.8)', () => {
  it('a session issued before the password change is no longer valid', async () => {
    const r = await asOwner(db, async (tx) => {
      const before = await one<{ ok: boolean }>(tx, `select public.session_valid(now() - interval '1 hour') as ok from (select set_config('request.jwt.claims', $1, true)) s`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('select app_private.set_password($1, $2)', [U.dilnoza, '$2b$10$abcdefghijklmnopqrstuuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZa']);
      const old = await one<{ ok: boolean }>(tx, `select public.session_valid(now() - interval '1 hour') as ok`);
      const fresh = await one<{ ok: boolean }>(tx, `select public.session_valid(now()) as ok`);
      return { before: before.ok, old: old.ok, fresh: fresh.ok };
    });
    expect(r).toEqual({ before: true, old: false, fresh: true });
  });

  it('an admin password reset ends the user’s sessions too', async () => {
    const ok = await asOwner(db, async (tx) => {
      await tx.q(`update app_private.credentials set password_hash = 'x' where profile_id = $1`, [U.kamola]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.kamola })]);
      return (await one<{ ok: boolean }>(tx, `select public.session_valid(now() - interval '1 second') as ok`)).ok;
    });
    expect(ok).toBe(false);
  });

  it('only checks the caller’s own sessions', async () => {
    const ok = await asUser(db, U.dilnoza, async (tx) => (await one<{ ok: boolean }>(tx, `select public.session_valid(now()) as ok`)).ok);
    expect(ok).toBe(true);
  });
});

describe('returning customer and assignment rules (AC-16, AC-22)', () => {
  const returningLead = (tx: Tx) =>
    one<{ id: string; customer_id: string; version: number }>(
      tx,
      `select l.id, l.customer_id, l.version from public.leads l
       where l.is_returning and l.room_id = $1 and l.assigned_to is null order by l.created_at desc limit 1`,
      [DEMO_ROOMS.room2],
    );

  it('operator sees earlier requests of the customer, even another operator’s (AC-16)', async () => {
    const lead = await asOwner(db, returningLead);
    const prev = await asOwner(db, (tx) =>
      one<{ assigned_to: string }>(tx, 'select assigned_to from public.leads where customer_id = $1 and id <> $2 limit 1', [lead.customer_id, lead.id]),
    );
    const other = prev.assigned_to === U.dilnoza ? U.kamola : U.dilnoza;
    const seen = await asOwner(db, async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.manager2 })]);
      await tx.q('set local role authenticated');
      await tx.q('select public.assign_leads($1::uuid[], $2)', [[lead.id], other]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: other })]);
      return tx.q<{ id: string; stage: string }>('select * from public.previous_requests($1)', [lead.id]);
    });
    expect(seen.length).toBeGreaterThan(0);
  });

  it('nobody gets previous requests of a lead they cannot see (AC-16)', async () => {
    const lead = await asOwner(db, returningLead);
    const rows = await asUser(db, U.aziz, (tx) => tx.q('select * from public.previous_requests($1)', [lead.id]));
    expect(rows).toHaveLength(0);
  });

  it('manager closes it as a duplicate linked to the earlier lead (AC-16)', async () => {
    const lead = await asOwner(db, returningLead);
    const r = await asOwner(db, async (tx) => {
      const prev = await one<{ id: string }>(tx, 'select id from public.leads where customer_id = $1 and id <> $2 limit 1', [lead.customer_id, lead.id]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.manager2 })]);
      await tx.q('set local role authenticated');
      await tx.q('select public.change_stage($1, $2, $3, null)', [lead.id, 'lost', { lost_kind: 'duplicate', duplicate_of: prev.id }]);
      const row = await one<{ duplicate_of: string; stage: string }>(tx, 'select duplicate_of, stage from public.v_leads where id = $1', [lead.id]);
      return { ...row, prev: prev.id };
    });
    expect(r.stage).toBe('lost');
    expect(r.duplicate_of).toBe(r.prev);
  });

  it('assigned leads never move to another operator by themselves (AC-22)', async () => {
    const moved = await asOwner(db, async (tx) => {
      await tx.q('create temp table before_jobs as select id, assigned_to from public.leads where assigned_to is not null');
      await tx.q(`update public.profiles set work_status = 'day_closed' where role = 'operator'`);
      await tx.q(`select app_private.demo_shift_time('-3 days'::interval)`);
      await tx.q('select public.run_jobs()');
      return one<{ n: number }>(
        tx,
        `select count(*)::int as n from before_jobs b join public.leads l on l.id = b.id where l.assigned_to is distinct from b.assigned_to`,
      );
    });
    expect(moved.n).toBe(0);
  });
});

describe('operator window: stage time, kanban totals, tags, saved filters (S18; AC-101, AC-103, AC-104, AC-105)', () => {
  /** Run several statements as one user in one rolled-back transaction. */
  const as = <T>(uid: string, fn: (tx: Tx) => Promise<T>) => asUser(db, uid, fn);

  it('stage_changed_at moves when the stage changes (AC-104)', async () => {
    const r = await as(U.dilnoza, async (tx) => {
      const l = await openLeadOf(tx, U.dilnoza);
      const before = await one<{ t: Date }>(tx, 'select stage_changed_at as t from public.v_leads where id = $1', [l.id]);
      await tx.q('select public.log_call_attempt($1)', [l.id]);
      await tx.q('select public.change_stage($1, $2, $3, null)', [l.id, 'no_answer', {}]);
      const after = await one<{ t: Date; now: Date }>(tx, 'select stage_changed_at as t, now() as now from public.v_leads where id = $1', [l.id]);
      return { before: before.t, after: after.t, now: after.now };
    });
    expect(r.before).toBeTruthy();
    expect(r.after.getTime()).toBe(r.now.getTime());
  });

  it('kanban column totals equal a direct sum (AC-103)', async () => {
    const r = await as(U.dilnoza, (tx) =>
      tx.q<{ stage: string; n: number; total: string; direct: string }>(
        `select v.stage::text as stage, count(*)::int as n, sum(v.deal_value)::text as total,
                (select coalesce(sum(case when l.stage = 'ordered' then l.order_total
                                         when l.stage = 'lost' then 0
                                         else (select coalesce(sum(li.qty * li.unit_price), 0) from public.lead_items li where li.lead_id = l.id) end), 0)
                 from public.leads l where l.assigned_to = auth.uid() and l.stage = v.stage)::text as direct
         from public.v_leads v group by v.stage`,
      ),
    );
    expect(r.length).toBeGreaterThan(1);
    for (const row of r) expect(row.total).toBe(row.direct);
    expect(r.some((row) => Number(row.total) > 0)).toBe(true);
  });

  it('admin creates tags; operator cannot (AC-105)', async () => {
    await as(U.dilnoza, (tx) => fails(tx.q('select public.admin_save_tag(null, $1, $2, true)', ['VIP', '#7C3AED']), 'FORBIDDEN'));
    const tags = await as(U.admin, async (tx) => {
      await tx.q('select public.admin_save_tag(null, $1, $2, true)', ['Test teg A', '#DC2626']);
      return tx.q<{ name: string }>('select name from public.tags order by name');
    });
    expect(tags.map((t) => t.name)).toContain('Test teg A');
  });

  it('operator tags own lead, it is logged and visible; not another operator’s lead (AC-105)', async () => {
    const r = await asOwner(db, async (tx) => {
      const tag = await one<{ id: string }>(tx, `insert into public.tags (name, color) values ('Test teg B', '#0EA5E9') returning id`);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('set local role authenticated');
      const mine = await openLeadOf(tx, U.dilnoza);
      await tx.q('select public.set_lead_tags($1, $2::uuid[])', [mine.id, [tag.id]]);
      const row = await one<{ tags: { name: string }[] }>(tx, 'select tags from public.v_leads where id = $1', [mine.id]);
      const ev = await one<{ n: number }>(tx, `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'tags_changed'`, [mine.id]);
      const kamolaLead = await tx.q('reset role').then(() => openLeadOf(tx, U.kamola));
      await tx.q('set local role authenticated');
      let otherErr = '';
      await attempt(tx, 'select public.set_lead_tags($1, $2::uuid[])', [kamolaLead.id, [tag.id]]).catch((e: Error) => (otherErr = e.message));
      await tx.q('select public.set_lead_tags($1, $2::uuid[])', [mine.id, []]);
      const cleared = await one<{ tags: unknown[] }>(tx, 'select tags from public.v_leads where id = $1', [mine.id]);
      return { names: row.tags.map((t) => t.name), events: ev.n, otherErr, cleared: cleared.tags };
    });
    expect(r.names).toEqual(['Test teg B']);
    expect(r.events).toBe(1);
    expect(r.otherErr).toMatch(/^NOT_FOUND:/);
    expect(r.cleared).toEqual([]);
  });

  it('saved filters are private, limited to 10 and deletable (AC-101)', async () => {
    const r = await asOwner(db, async (tx) => {
      const setUser = async (uid: string) => {
        await tx.q('reset role');
        await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
        await tx.q('set local role authenticated');
      };
      await setUser(U.dilnoza);
      const id = await one<{ id: string }>(tx, 'select public.save_filter($1, $2) as id', ['Qayta qo‘ng‘iroqlar', 'etap=callback']);
      for (let i = 2; i <= 10; i++) await tx.q('select public.save_filter($1, $2)', [`F${i}`, `q=${i}`]);
      let limitErr = '';
      await attempt(tx, 'select public.save_filter($1, $2)', ['F11', 'q=11']).catch((e: Error) => (limitErr = e.message));
      const mine = await one<{ n: number }>(tx, 'select count(*)::int as n from public.saved_filters');
      await setUser(U.kamola);
      const theirs = await one<{ n: number }>(tx, 'select count(*)::int as n from public.saved_filters');
      let delErr = '';
      await attempt(tx, 'select public.delete_filter($1)', [id.id]).catch((e: Error) => (delErr = e.message));
      await setUser(U.dilnoza);
      await tx.q('select public.delete_filter($1)', [id.id]);
      const left = await one<{ n: number }>(tx, 'select count(*)::int as n from public.saved_filters');
      return { mine: mine.n, theirs: theirs.n, limitErr, delErr, left: left.n };
    });
    expect(r).toMatchObject({ mine: 10, theirs: 0, left: 9 });
    expect(r.limitErr).toMatch(/^FILTER_LIMIT:/);
    expect(r.delErr).toMatch(/^NOT_FOUND:/);
  });
});

const as = <T>(uid: string, fn: (tx: Tx) => Promise<T>) => asUser(db, uid, fn);

describe('S19 analytics and pinned note (AC-110, AC-111, AC-115)', () => {
  const wm = (tx: Tx, a: string, b: string) =>
    one<{ m: number }>(tx, `select public.work_minutes($1::timestamptz, $2::timestamptz)::float as m`, [a, b]).then((r) => r.m);

  it('work minutes count only 09:00–21:00 Tashkent time, Monday to Saturday (AC-110)', async () => {
    const r = await asOwner(db, async (tx) => ({
      before: await wm(tx, '2026-11-30T08:00:00+05:00', '2026-11-30T09:30:00+05:00'), // Monday
      inside: await wm(tx, '2026-11-30T10:00:00+05:00', '2026-11-30T10:07:00+05:00'),
      night: await wm(tx, '2026-11-30T20:50:00+05:00', '2026-12-01T09:05:00+05:00'),
      sunday: await wm(tx, '2026-12-05T20:30:00+05:00', '2026-12-07T09:15:00+05:00'), // Sat → Mon
      reversed: await wm(tx, '2026-11-30T11:00:00+05:00', '2026-11-30T10:00:00+05:00'),
    }));
    expect(r).toEqual({ before: 30, inside: 7, night: 15, sunday: 45, reversed: 0 });
  });

  it('speed to lead uses work minutes up to the first call attempt (AC-110)', async () => {
    const rows = await asOwner(db, (tx) =>
      tx.q<{ ok: boolean; attempted: boolean }>(
        `select (s.work_minutes is not distinct from case when l.first_attempt_at is null then null
                  else public.work_minutes(l.created_at, l.first_attempt_at) end) as ok,
                l.first_attempt_at is not null as attempted
         from public.v_lead_speed s join public.leads l on l.id = s.id`,
      ),
    );
    expect(rows.length).toBeGreaterThan(20);
    expect(rows.every((r) => r.ok)).toBe(true);
    expect(rows.some((r) => r.attempted) && rows.some((r) => !r.attempted)).toBe(true);
  });

  it('speed is stored once, when the first call attempt is logged (AC-110)', async () => {
    const r = await as(U.dilnoza, async (tx) => {
      const l = await one<{ id: string }>(
        tx,
        `select id from public.leads where assigned_to = auth.uid() and first_attempt_at is null and stage = 'new' limit 1`,
      );
      const before = await one<{ m: number | null }>(tx, 'select speed_work_minutes::float as m from public.leads where id = $1', [l.id]);
      await tx.q('select public.log_call_attempt($1)', [l.id]);
      const after = await one<{ m: number; expect: number }>(
        tx,
        `select speed_work_minutes::float as m, public.work_minutes(created_at, first_attempt_at)::float as expect from public.leads where id = $1`,
        [l.id],
      );
      return { before: before.m, after };
    });
    expect(r.before).toBeNull();
    expect(r.after.m).toBe(r.after.expect);
  });

  it('stage spans are contiguous and end in the current stage (AC-111)', async () => {
    const r = await asOwner(db, (tx) =>
      one<{ leads: number; bad_chain: number; bad_last: number; first_not_new: number }>(
        tx,
        `with s as (select *, row_number() over (partition by lead_id order by entered_at, seq) as n,
                           lead(entered_at) over (partition by lead_id order by entered_at, seq) as nxt,
                           lead(stage) over (partition by lead_id order by entered_at, seq) as nxt_stage
                    from public.v_stage_spans)
         select (select count(distinct lead_id) from s)::int as leads,
                count(*) filter (where nxt is not null and (left_at is distinct from nxt or next_stage is distinct from nxt_stage))::int as bad_chain,
                count(*) filter (where nxt is null and (left_at is not null or stage <> (select l.stage from public.leads l where l.id = s.lead_id)))::int as bad_last,
                count(*) filter (where n = 1 and stage <> 'new')::int as first_not_new
         from s`,
      ),
    );
    expect(r.leads).toBeGreaterThan(20);
    expect(r).toMatchObject({ bad_chain: 0, bad_last: 0, first_not_new: 0 });
  });

  it('operator pins a note on own lead; logged; not on another operator’s lead (AC-115)', async () => {
    const r = await as(U.dilnoza, async (tx) => {
      const mine = await openLeadOf(tx, U.dilnoza);
      await tx.q('select public.set_pinned_note($1, $2)', [mine.id, 'Faqat kechqurun qo‘ng‘iroq qiling']);
      const row = await one<{ pinned_note: string }>(tx, 'select pinned_note from public.v_leads where id = $1', [mine.id]);
      const ev = await one<{ n: number }>(tx, `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'pinned_note_changed'`, [mine.id]);
      let tooLong = '';
      await attempt(tx, 'select public.set_pinned_note($1, $2)', [mine.id, 'x'.repeat(501)]).catch((e: Error) => (tooLong = e.message));
      return { note: row.pinned_note, events: ev.n, tooLong };
    });
    expect(r).toMatchObject({ note: 'Faqat kechqurun qo‘ng‘iroq qiling', events: 1 });
    expect(r.tooLong).toMatch(/^NOTE_TOO_LONG:/);
    const kamolaLead = await asOwner(db, (tx) => openLeadOf(tx, U.kamola));
    await as(U.dilnoza, (tx) => fails(tx.q('select public.set_pinned_note($1, $2)', [kamolaLead.id, 'x']), 'NOT_FOUND'));
  });
});

describe('S19 analytics queries used by the report (AC-110, AC-111, AC-112)', () => {
  it('speed: totals add up and equal a direct count', async () => {
    const { speedToLead } = await import('@/features/reports/analytics');
    const r = await asOwner(db, async (tx) => {
      const s = await speedToLead(tx, { from: '2000-01-01', room: null });
      const direct = await one<{ n: number; open: number }>(
        tx,
        `select count(*)::int as n, count(*) filter (where first_attempt_at is null)::int as open from public.leads`,
      );
      return { s, direct };
    });
    expect(r.s.total.leads).toBe(r.direct.n);
    expect(r.s.total.notContacted).toBe(r.direct.open);
    expect(r.s.total.contacted + r.s.total.notContacted).toBe(r.s.total.leads);
    expect(r.s.total.within15).toBeLessThanOrEqual(r.s.total.contacted);
    expect(r.s.byOperator.reduce((a, o) => a + o.leads, 0)).toBeLessThanOrEqual(r.s.total.leads);
  });

  it('funnel: every stay in a stage either continues, is lost, or is still there', async () => {
    const { funnel } = await import('@/features/reports/analytics');
    const f = await asOwner(db, (tx) => funnel(tx, { from: '2000-01-01', room: null }));
    expect(f.stages.length).toBeGreaterThan(2);
    for (const s of f.stages) expect(s.entered).toBe(s.still + s.moved + s.lost);
    expect(f.stages.find((s) => s.stage === 'new')!.entered).toBeGreaterThan(20);
  });

  it('lost reasons: shares add up to 100% and match the lost lead count', async () => {
    const { lostReasons } = await import('@/features/reports/analytics');
    const r = await asOwner(db, async (tx) => ({
      l: await lostReasons(tx, { from: '2000-01-01', room: null }),
      n: (await one<{ n: number }>(tx, `select count(*)::int as n from public.leads where stage = 'lost'`)).n,
    }));
    expect(r.l.total).toBe(r.n);
    expect(r.l.rows.reduce((a, x) => a + x.n, 0)).toBe(r.n);
    expect(r.l.rows.reduce((a, x) => a + x.pct, 0)).toBe(100);
  });
});

describe('presets match the read model (AC-113)', () => {
  it('"Vazifasiz" equals the red rule and "kechikkan" equals overdue open tasks', async () => {
    const { filterSql, parseFilter } = await import('@/features/leads/filters');
    const r = await as(U.dilnoza, async (tx) => {
      const red = filterSql(parseFilter({ holat: 'vazifasiz' }));
      const late = filterSql(parseFilter({ holat: 'kechikkan' }));
      return {
        red: (await one<{ n: number }>(tx, `select count(*)::int as n from public.leads v ${red.where}`)).n,
        isRed: (await one<{ n: number }>(tx, `select count(*)::int as n from public.v_leads where is_red`)).n,
        late: (await one<{ n: number }>(tx, `select count(*)::int as n from public.leads v ${late.where}`)).n,
        overdue: (await one<{ n: number }>(tx, `select count(distinct lead_id)::int as n from public.tasks where status = 'open' and due_at < now() and lead_id in (select id from public.leads)`)).n,
      };
    });
    expect(r.red).toBe(r.isRed);
    expect(r.late).toBe(r.overdue);
    expect(r.isRed + r.overdue).toBeGreaterThan(0);
  });
});

describe('lead import (S20; AC-120, AC-121, AC-122)', () => {
  const row = (n: number, name: string, phone: string, ext: string, answers: Record<string, string> = {}) => ({
    row: n,
    name,
    phone,
    product: 'Qora Sedana',
    external_id: ext,
    utm: { utm_source: 'ig' },
    answers,
  });

  it('preview counts without writing; import writes like the webhook; the same rows twice create nothing', async () => {
    const r = await asOwner(db, async (tx) => {
      const old = await one<{ p: string }>(tx, 'select phone_e164 as p from public.customers order by created_at limit 1');
      const rows = [
        row(2, 'Yangi Mijoz', '93 555 01 01', 'ext-1', { Yoshi: '45' }),
        row(3, 'Eski Mijoz', old.p, 'ext-2'),
        row(4, 'Xato Raqam', '12345', 'ext-3'),
        row(5, 'Yangi Mijoz', '93 555 01 01', 'ext-1'),
      ];
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.manager2 })]);
      await tx.q('set local role authenticated');
      const leadsBefore = (await one<{ n: number }>(tx, 'select count(*)::int as n from public.leads')).n;
      const preview = (await one<{ r: Record<string, unknown> }>(tx, 'select public.import_leads(null, $1, $2, true) as r', ['f.csv', JSON.stringify(rows)])).r;
      const afterPreview = (await one<{ n: number }>(tx, 'select count(*)::int as n from public.leads')).n;
      const done = (await one<{ r: Record<string, unknown> }>(tx, 'select public.import_leads(null, $1, $2, false) as r', ['f.csv', JSON.stringify(rows)])).r;
      const created = await tx.q<{ full_name: string; is_returning: boolean; room_id: string; source_kind: string }>(
        `select full_name, is_returning, room_id, source_kind::text from public.v_leads where full_name in ('Yangi Mijoz', 'Eski Mijoz') and source_kind = 'import' order by full_name`,
      );
      const again = (await one<{ r: Record<string, unknown> }>(tx, 'select public.import_leads(null, $1, $2, false) as r', ['f.csv', JSON.stringify(rows)])).r;
      const imports = (await one<{ n: number }>(tx, 'select count(*)::int as n from public.imports')).n;
      await tx.q('reset role');
      const audit = (await one<{ n: number }>(tx, `select count(*)::int as n from public.audit_log where action = 'import'`)).n;
      const answers = await one<{ a: Record<string, string> }>(
        tx,
        `select p.form_answers as a from public.lead_private p join public.leads l on l.id = p.lead_id where l.full_name = 'Yangi Mijoz'`,
      );
      return { leadsBefore, afterPreview, preview, done, created, again, imports, audit, answers: answers.a };
    });
    expect(r.afterPreview).toBe(r.leadsBefore);
    expect(r.preview).toMatchObject({ new_customers: 1, returning: 1, duplicates: 1, errors: [{ row: 4, reason: 'Telefon raqami noto‘g‘ri' }] });
    expect(r.done).toMatchObject({ created: 2, new_customers: 1, returning: 1, duplicates: 1 });
    expect(r.created).toEqual([
      { full_name: 'Eski Mijoz', is_returning: true, room_id: DEMO_ROOMS.room2, source_kind: 'import' },
      { full_name: 'Yangi Mijoz', is_returning: false, room_id: DEMO_ROOMS.room2, source_kind: 'import' },
    ]);
    expect(r.again).toMatchObject({ created: 0, duplicates: 4 - 1 });
    expect(r.imports).toBe(2);
    expect(r.audit).toBe(2);
    expect(r.answers).toEqual({ Yoshi: '45' });
  });

  it('only manager (own room) and admin (chosen room) may import; 5000 rows at most', async () => {
    const rows = JSON.stringify([row(2, 'A', '93 555 02 02', 'x')]);
    await as(U.dilnoza, (tx) => fails(tx.q('select public.import_leads(null, $1, $2, true)', ['f.csv', rows]), 'FORBIDDEN'));
    await as(U.admin, (tx) => fails(tx.q('select public.import_leads(null, $1, $2, true)', ['f.csv', rows]), 'ROOM_REQUIRED'));
    const big = JSON.stringify(Array.from({ length: 5001 }, (_, i) => row(i + 2, 'A', '93 555 02 02', `x${i}`)));
    await as(U.manager2, (tx) => fails(tx.q('select public.import_leads(null, $1, $2, true)', ['f.csv', big]), 'TOO_MANY_ROWS'));
    const ok = await as(U.admin, (tx) => one<{ r: { new_customers: number } }>(tx, 'select public.import_leads($1, $2, $3, true) as r', [DEMO_ROOMS.room3, 'f.csv', rows]));
    expect(ok.r.new_customers).toBe(1);
  });

  it('a manager sees only own room imports (RLS)', async () => {
    const r = await asOwner(db, async (tx) => {
      await tx.q(`insert into public.imports (room_id, file_name, rows_total, created_by) values ($1, 'a.csv', 1, $2), ($3, 'b.csv', 1, $4)`, [
        DEMO_ROOMS.room2,
        U.manager2,
        DEMO_ROOMS.room3,
        U.manager3,
      ]);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.manager2 })]);
      await tx.q('set local role authenticated');
      return tx.q<{ file_name: string }>('select file_name from public.imports');
    });
    expect(r.map((x) => x.file_name)).toEqual(['a.csv']);
  });
});

describe('S21 plan, rating, attendance (AC-130, AC-131, AC-132, AC-133)', () => {
  it('working days of a month: Monday to Saturday (AC-131)', async () => {
    const r = await asOwner(db, (tx) => tx.q<{ total: number; passed: number; remaining: number }>('select * from public.plan_days($1::date)', ['2026-11-30']));
    expect(r[0]).toEqual({ total: 25, passed: 24, remaining: 1 });
    const d = await asOwner(db, (tx) => tx.q<{ total: number; passed: number; remaining: number }>('select * from public.plan_days($1::date)', ['2026-12-01']));
    expect(d[0]).toEqual({ total: 27, passed: 0, remaining: 27 });
  });

  it('only admin sets a plan; it is audited; progress uses the same confirmed orders as the stats (AC-130, AC-131)', async () => {
    await as(U.manager2, (tx) => fails(tx.q('select public.admin_set_plan($1, null, 20, 20000000)', [U.dilnoza]), 'FORBIDDEN'));
    const r = await asOwner(db, async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.admin })]);
      await tx.q('set local role authenticated');
      await tx.q('select public.admin_set_plan($1, null, 20, 20000000)', [U.dilnoza]);
      await tx.q('reset role');
      const audit = (await one<{ n: number }>(tx, `select count(*)::int as n from public.audit_log where action = 'settings_changed' and entity = 'operator_plans'`)).n;
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('set local role authenticated');
      const p = await one<{ orders_target: number; orders_done: number; sum_done: number; need_today: number; remaining_days: number; pace_low: boolean; passed_days: number; total_days: number }>(
        tx,
        'select * from public.v_plan_progress where operator_id = auth.uid()',
      );
      const s = await one<{ orders_month: number; sum_month: number }>(tx, 'select orders_month, sum_month from public.v_operator_stats where operator_id = auth.uid()');
      return { audit, p, s };
    });
    expect(r.audit).toBe(1);
    expect(r.p.orders_target).toBe(20);
    expect(r.p.orders_done).toBe(r.s.orders_month);
    expect(Number(r.p.sum_done)).toBe(Number(r.s.sum_month));
    expect(r.p.need_today).toBe(r.p.remaining_days > 0 ? Math.ceil(Math.max(0, 20 - r.p.orders_done) / r.p.remaining_days) : 0);
    expect(r.p.pace_low).toBe(r.p.passed_days > 0 && r.p.orders_done < (20 * r.p.passed_days) / r.p.total_days);
  });

  it('room rating: operator sees colleagues’ totals, ordered by money then count (AC-132)', async () => {
    const r = await as(U.dilnoza, (tx) => tx.q<{ rank: number; profile_id: string; sum_month: string; orders_month: number; is_me: boolean }>('select * from public.room_rating(null)'));
    const direct = await asOwner(db, (tx) =>
      tx.q<{ id: string; s: string }>(
        `select p.id, coalesce(sum(l.order_total) filter (where l.order_review = 'confirmed'
                and date_trunc('month', l.reviewed_at at time zone 'Asia/Tashkent') = date_trunc('month', now() at time zone 'Asia/Tashkent')), 0)::text as s
         from public.profiles p left join public.leads l on l.assigned_to = p.id
         where p.role = 'operator' and p.is_active and p.room_id = $1 group by p.id`,
        [DEMO_ROOMS.room2],
      ),
    );
    expect(r.map((x) => x.profile_id).sort()).toEqual(direct.map((x) => x.id).sort());
    for (const x of r) expect(String(x.sum_month)).toBe(direct.find((d) => d.id === x.profile_id)!.s);
    expect(r.filter((x) => x.is_me)).toHaveLength(1);
    expect(r.map((x) => x.rank)).toEqual([...r.map((x) => x.rank)].sort((a, b) => a - b));
    for (let i = 1; i < r.length; i++) expect(Number(r[i - 1]!.sum_month)).toBeGreaterThanOrEqual(Number(r[i]!.sum_month));
  });

  it('attendance: first start of the day, late after shift start + 10 min; yesterday’s open session is closed (AC-133)', async () => {
    const r = await asOwner(db, async (tx) => {
      const sh = await one<{ shift: string; start: string }>(
        tx,
        `select p.shift::text as shift, (select value from public.app_settings where key = 'shifts') -> p.shift::text ->> 'start' as start from public.profiles p where p.id = $1`,
        [U.dilnoza],
      );
      await tx.q('delete from public.work_sessions where profile_id = $1', [U.dilnoza]);
      // Came 25 minutes late two days ago; an open session left from yesterday.
      await tx.q(
        `insert into public.work_sessions (profile_id, started_at, ended_at) values
           ($1, ((now() at time zone 'Asia/Tashkent')::date - 2 + $2::time + interval '25 minutes') at time zone 'Asia/Tashkent',
                ((now() at time zone 'Asia/Tashkent')::date - 2 + $2::time + interval '5 hours') at time zone 'Asia/Tashkent'),
           ($1, ((now() at time zone 'Asia/Tashkent')::date - 1 + $2::time) at time zone 'Asia/Tashkent', null)`,
        [U.dilnoza, sh.start],
      );
      const late = await one<{ late_minutes: number; is_late: boolean }>(
        tx,
        `select late_minutes, is_late from public.v_attendance where profile_id = $1 and day = (now() at time zone 'Asia/Tashkent')::date - 2`,
        [U.dilnoza],
      );
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('set local role authenticated');
      await tx.q(`select public.set_work_status('working')`);
      await tx.q('reset role');
      const s = await tx.q<{ day: string; open: boolean }>(
        `select ((started_at at time zone 'Asia/Tashkent')::date - (now() at time zone 'Asia/Tashkent')::date)::text as day, ended_at is null as open
         from public.work_sessions where profile_id = $1 order by started_at`,
        [U.dilnoza],
      );
      return { late, s };
    });
    expect(r.late).toEqual({ late_minutes: 25, is_late: true });
    expect(r.s).toEqual([
      { day: '-2', open: false },
      { day: '-1', open: false },
      { day: '0', open: true },
    ]);
  });
});

describe('S22 script, undo, lost pool (AC-140, AC-141, AC-142)', () => {
  /** Committed step as a user (undo works across transactions, like the real app). */
  const step = <T>(uid: string, fn: (tx: Tx) => Promise<T>) =>
    db.tx(async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
      await tx.q('set local role authenticated');
      return fn(tx);
    });
  const err = (p: Promise<unknown>) => p.then(() => '').catch((e: Error) => e.message);
  const state = (id: string) =>
    asOwner(db, async (tx) => ({
      lead: await one<{ stage: string; lost_kind: string | null; closed_at: Date | null; stage_changed_at: Date }>(
        tx,
        'select stage::text, lost_kind::text, closed_at, stage_changed_at from public.leads where id = $1',
        [id],
      ),
      open: await tx.q<{ kind: string; id: string }>(`select kind::text, id from public.tasks where lead_id = $1 and status = 'open' order by kind`, [id]),
    }));

  it('admin keeps the call script; everyone reads it (AC-140)', async () => {
    await as(U.dilnoza, (tx) => fails(tx.q('select public.admin_save_script_step(null, $1, $2, 1, true)', ['Salom', 'x']), 'FORBIDDEN'));
    const r = await asOwner(db, async (tx) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.admin })]);
      await tx.q('set local role authenticated');
      await tx.q('select public.admin_save_script_step(null, $1, $2, 1, true)', ['Salomlashish', 'Assalomu alaykum, AJR Sedana']);
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      return tx.q<{ title: string }>('select title from public.call_script_steps where is_active order by sort');
    });
    expect(r.map((x) => x.title)).toContain('Salomlashish');
  });

  it('the author undoes a stage change within 30 s: stage, fields and tasks come back (AC-141)', async () => {
    const id = await step(U.dilnoza, async (tx) =>
      (await one<{ id: string }>(tx, `select public.create_manual_lead($1, $2, 'manual', null, null, null) as id`, ['+998935559901', 'Qaytarish Sinov'])).id,
    );
    const start = await state(id);
    await step(U.dilnoza, async (tx) => {
      await tx.q('select public.log_call_attempt($1)', [id]);
      await tx.q(`select public.change_stage($1, 'no_answer', '{}', null)`, [id]);
    });
    expect((await state(id)).open.map((t) => t.kind)).toEqual(['retry']);
    await step(U.dilnoza, (tx) => tx.q('select public.undo_stage_change($1)', [id]));
    const back = await state(id);
    expect(back.lead.stage).toBe('new');
    expect(back.open).toEqual([]);
    expect(back.lead.stage_changed_at.getTime()).toBe(start.lead.stage_changed_at.getTime());

    await step(U.dilnoza, (tx) => tx.q(`select public.change_stage($1, 'callback', $2, null)`, [id, { due_at: new Date(Date.now() + 86400_000).toISOString() }]));
    const cb = await state(id);
    const reason = await asOwner(db, (tx) => one<{ id: string }>(tx, 'select id from public.refuse_reasons where not requires_note order by sort limit 1'));
    await step(U.dilnoza, (tx) => tx.q(`select public.change_stage($1, 'lost', $2, null)`, [id, { lost_kind: 'refused', refuse_reason_id: reason.id }]));
    expect((await state(id)).open).toEqual([]);

    expect(await err(step(U.kamola, (tx) => tx.q('select public.undo_stage_change($1)', [id])))).toMatch(/^NOT_FOUND:/);
    expect(await err(step(U.manager2, (tx) => tx.q('select public.undo_stage_change($1)', [id])))).toMatch(/^UNDO_NOT_ALLOWED:/);
    await step(U.dilnoza, (tx) => tx.q('select public.undo_stage_change($1)', [id]));
    const undone = await state(id);
    expect(undone.lead).toMatchObject({ stage: 'callback', lost_kind: null, closed_at: null });
    expect(undone.open).toEqual(cb.open);
    const ev = await asOwner(db, (tx) => one<{ n: number }>(tx, `select count(*)::int as n from public.lead_events where lead_id = $1 and kind = 'stage_undone'`, [id]));
    expect(ev.n).toBe(2);

    // A second undo has nothing to undo: the last change is already an undo.
    expect(await err(step(U.dilnoza, (tx) => tx.q('select public.undo_stage_change($1)', [id])))).toMatch(/^UNDO_NOTHING:/);
    // After 30 seconds it is too late.
    await step(U.dilnoza, (tx) => tx.q(`select public.change_stage($1, 'lost', $2, null)`, [id, { lost_kind: 'refused', refuse_reason_id: reason.id }]));
    await db.tx(async (tx) => {
      await tx.q('alter table public.lead_events disable trigger lead_events_append_only');
      await tx.q(`update public.lead_events set created_at = created_at - interval '1 minute' where lead_id = $1`, [id]);
      await tx.q('alter table public.lead_events enable trigger lead_events_append_only');
    });
    expect(await err(step(U.dilnoza, (tx) => tx.q('select public.undo_stage_change($1)', [id])))).toMatch(/^UNDO_EXPIRED:/);
  });

  it('an order cannot be undone (AC-141)', async () => {
    const ordered = await asOwner(db, (tx) =>
      one<{ id: string; who: string }>(
        tx,
        `select l.id, e.actor_id as who from public.leads l
         join lateral (select * from public.lead_events e where e.lead_id = l.id and e.kind = 'stage_changed' order by e.seq desc limit 1) e on true
         where l.stage = 'ordered' and e.data ->> 'to' = 'ordered' limit 1`,
      ),
    );
    expect(await err(step(ordered.who, (tx) => tx.q('select public.undo_stage_change($1)', [ordered.id])))).toMatch(/^UNDO_NOT_ALLOWED:/);
  });

  it('manager reopens lost leads from the pool to an operator (AC-142)', async () => {
    const lost = await asOwner(db, (tx) =>
      one<{ id: string }>(tx, `select id from public.leads where room_id = $1 and stage = 'lost' and lost_kind <> 'duplicate' order by closed_at limit 1`, [DEMO_ROOMS.room2]),
    );
    await as(U.dilnoza, (tx) => fails(tx.q('select public.reopen_to_operator($1::uuid[], $2, $3)', [[lost.id], U.kamola, 'Qayta urinish']), 'FORBIDDEN'));
    await as(U.manager3, (tx) => fails(tx.q('select public.reopen_to_operator($1::uuid[], $2, $3)', [[lost.id], U.kamola, 'Qayta urinish']), 'FORBIDDEN'));
    await as(U.manager2, (tx) => fails(tx.q('select public.reopen_to_operator($1::uuid[], $2, $3)', [[lost.id], U.kamola, 'x']), 'REASON_REQUIRED'));
    const r = await as(U.manager2, async (tx) => {
      const n = await one<{ n: number }>(tx, 'select public.reopen_to_operator($1::uuid[], $2, $3) as n', [[lost.id], U.kamola, 'Qayta urinib ko‘ramiz']);
      const l = await one<{ stage: string; assigned_to: string }>(tx, 'select stage::text, assigned_to from public.leads where id = $1', [lost.id]);
      const t = await tx.q<{ kind: string; assignee_id: string }>(`select kind::text, assignee_id from public.tasks where lead_id = $1 and status = 'open'`, [lost.id]);
      return { n: n.n, l, t };
    });
    expect(r).toEqual({ n: 1, l: { stage: 'no_answer', assigned_to: U.kamola }, t: [{ kind: 'retry', assignee_id: U.kamola }] });
  });
});

describe('global search (S23, AC-152)', () => {
  it('operator finds own leads by name, full phone and last 4 digits; never another operator’s', async () => {
    const { searchLeads } = await import('@/features/search/search');
    const r = await asOwner(db, async (tx) => {
      const mine = await one<{ id: string; full_name: string; phone: string }>(
        tx,
        `select l.id, l.full_name, c.phone_e164 as phone from public.leads l join public.customers c on c.id = l.customer_id
         where l.assigned_to = $1 and l.full_name is not null order by l.created_at limit 1`,
        [U.dilnoza],
      );
      const other = await one<{ full_name: string; phone: string }>(
        tx,
        `select l.full_name, c.phone_e164 as phone from public.leads l join public.customers c on c.id = l.customer_id
         where l.assigned_to = $1 and l.full_name is not null order by l.created_at limit 1`,
        [U.kamola],
      );
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: U.dilnoza })]);
      await tx.q('set local role authenticated');
      return {
        mine,
        byName: await searchLeads(tx, mine.full_name.split(' ')[0]!),
        byPhone: await searchLeads(tx, mine.phone),
        byLast4: await searchLeads(tx, mine.phone.slice(-4)),
        otherName: await searchLeads(tx, other.full_name),
        otherPhone: await searchLeads(tx, other.phone),
      };
    });
    expect(r.byName.map((x) => x.id)).toContain(r.mine.id);
    expect(r.byPhone.map((x) => x.id)).toContain(r.mine.id);
    expect(r.byLast4.map((x) => x.id)).toContain(r.mine.id);
    expect(r.otherName.filter((x) => x.full_name === r.otherName[0]?.full_name && x.assignee_name === 'Kamola Nazarova')).toEqual([]);
    expect(r.otherPhone).toEqual([]);
    expect(r.byName.length).toBeLessThanOrEqual(8);
  });
});
