import { afterAll, beforeAll, expect, it } from 'vitest';
import { baseFilter, customerHistory, listCustomers } from '@/features/customers/queries';
import { kanbanLeads, listLeads, newInboxStats, parseFilter } from '@/features/leads/queries';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let database: Driver;
beforeAll(async () => {
  database = await freshDb();
});
afterAll(async () => {
  await database?.close();
});

it('groups repeat leads into one customer and hides numbers and data outside the operator role', async () => {
  await asUser(database, users.operator, async (tx) => {
    const create = async () =>
      (
        await tx.q<{ result: { id: string } }>('select public.create_lead($1) result', [
          { full_name: 'Mijoz Baza Sinov', phone: '97 000 44 31' },
        ])
      )[0]!.result.id;
    const old = await create();
    await tx.q('select public.change_stage($1,$2,$3)', [old, 'refused', { reason: 'not_needed' }]);
    const latest = await create();
    const filter = baseFilter({ q: '97 000 44 31' });
    const x = await listCustomers(tx, filter);
    expect(x.total).toBe(1);
    expect(x.rows[0]).toMatchObject({ lead_id: [old, latest].sort().at(-1), leads: 2, orders: 0 });
    expect(x.rows[0]!.phone_masked).toContain('***');
    const history = await customerHistory(tx, x.rows[0]!.customer_id);
    expect(history.map((l) => l.id).sort()).toEqual([old, latest].sort());
    expect((await listCustomers(tx, { ...filter, onlyBuyers: true })).total).toBe(0);
  });

  const other = await asUser(
    database,
    users.operator2,
    async (tx) => (await listCustomers(tx, baseFilter({}))).rows[0],
  );
  expect(other).toBeDefined();
  await asUser(database, users.operator, async (tx) => {
    expect(await customerHistory(tx, other!.customer_id)).toEqual([]);
  });
});

it('keeps old orders unchanged and separates new inbox intake from Baza reactivation', async () => {
  const phone = '97 001 44 31';
  const create = 'select public.create_lead($1) as r';
  const baza = 'select public.create_baza_lead($1) as r';
  const customer = { full_name: 'Baza tarixiy xaridor', phone };
  type Hit = { r: { id: string; duplicate: boolean } };
  await asUser(database, users.operator, async (tx) => {
    const [original] = await tx.q<Hit>(create, [customer]);
    const [product] = await tx.q<{ id: string }>('select id from public.products limit 1');
    const originalId = original!.r.id;
    await tx.q('select public.change_stage($1,$2,$3)', [
      originalId, 'confirmed', { order: { total: 200000, items: [{ product_id: product!.id, qty: 1 }] } },
    ]);
    const [reactivation] = await tx.q<Hit>(baza, [{ previous_lead_id: originalId }]);
    const [same] = await tx.q<Hit>(baza, [{ previous_lead_id: originalId }]);
    expect(same!.r).toMatchObject({ id: reactivation!.r.id, duplicate: true });
    const [incoming] = await tx.q<Hit>(create, [{ ...customer, pipeline: 'baza' }]);
    expect(incoming!.r).toMatchObject({ duplicate: false });
    expect(reactivation!.r.id).not.toBe(incoming!.r.id);
    expect((await listLeads(tx, { q: phone, pipeline: 'lidlar' }, 1)).rows.map((r) => r.id).sort())
      .toEqual([originalId, incoming!.r.id].sort());
    expect((await kanbanLeads(tx, { q: phone, pipeline: 'baza' })).new.rows.map((r) => r.id))
      .toEqual([reactivation!.r.id]);
    const [old] = await tx.q('select pipeline, stage, order_total from public.v_leads where id = $1', [originalId]);
    expect(old).toMatchObject({ pipeline: 'lidlar', stage: 'confirmed', order_total: 200000 });
    expect((await listCustomers(tx, { ...baseFilter({ q: phone }), onlyBuyers: true })).total).toBe(1);
    expect((await listCustomers(tx, { ...baseFilter({ q: phone, oy: '5' }), onlyBuyers: true })).total).toBe(0);
  });

  const other = await asUser(database, users.operator2, async (tx) => {
    const result = await tx.q<{ id: string }>("select id from public.v_leads where owner_id = $1 and stage = 'confirmed' limit 1", [users.operator2]);
    return result[0]?.id;
  });
  expect(other).toBeDefined();
  await expect(asUser(database, users.operator, (tx) => tx.q(baza, [{ previous_lead_id: other }]))).rejects.toThrow(/NOT_FOUND/);
});

it('lists a customer whose last purchase is over six months old using the confirmed date', async () => {
  await asOwner(database, async (tx) => {
    await tx.q("update public.leads set confirmed_at = now() - interval '7 months' where stage = 'confirmed'");
    await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users.operator })]);
    await tx.q('set local role authenticated');
    const six = await listCustomers(tx, { ...baseFilter({ oy: '6' }), onlyBuyers: true });
    expect(six.total).toBeGreaterThan(0);
    const twelve = await listCustomers(tx, { ...baseFilter({ oy: '12' }), onlyBuyers: true });
    expect(twelve.total).toBe(0);
  });
});

it('does not assign a PBX event to the wrong card when both boards have the same phone', async () => {
  await asOwner(database, async (tx) => {
    const phone = '97 002 44 31';
    await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: users.operator })]);
    const input = { full_name: 'Baza va lid PBX sinovi', phone };
    await tx.q('select public.create_lead($1)', [input]);
    await tx.q('select public.create_baza_lead($1)', [input]);
    const [call] = await tx.q('select public.log_call($1) as result', [
      { call_id: 'baza-dual-unassigned', phone, direction: 'out', status: 'no_answer' },
    ]);
    expect(call?.result).toMatchObject({ ok: true, lead_id: null, auto_no_answer: false });
    const rows = await tx.q("select stage from public.v_leads where phone_e164 = '+998970024431'");
    expect(rows).toEqual([{ stage: 'new' }, { stage: 'new' }]);
  });
});

it('queues active cards by action time without mixing pipelines or exposing another operator', async () => {
  await asOwner(database, async (tx) => {
    const actor = (sub: string) => tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub })]);
    const add = async (tail: string, baza = false) => {
      const [r] = await tx.q<{ result: { id: string } }>(
        baza ? 'select public.create_baza_lead($1) as result' : 'select public.create_lead($1) as result',
        [{ full_name: 'Navbat regression', phone: '97 042 18 ' + tail }],
      );
      return r!.result.id;
    };
    await actor(users.operator);
    const overdue = await add('11');
    const today = await add('12');
    const later = await add('13');
    const without = await add('14');
    const closed = await add('15');
    const bazaOverdue = await add('16', true);
    await actor(users.operator2);
    const other = await add('17');
    await tx.q("update public.tasks set due_at=now()-interval '1 day' where lead_id=any($1::uuid[])", [[overdue, bazaOverdue, other]]);
    await tx.q("update public.tasks set due_at=now() + (((date_trunc('day', now() at time zone 'Asia/Tashkent') + interval '1 day') at time zone 'Asia/Tashkent') - now()) / 2 where lead_id=$1", [today]);
    await tx.q("update public.tasks set due_at=now()+interval '2 days' where lead_id=$1", [later]);
    await tx.q('update public.tasks set canceled_at=now() where lead_id=$1', [without]);
    await tx.q("update public.leads set stage='refused' where id=$1", [closed]);
    await actor(users.operator);
    await tx.q('set local role authenticated');
    const get = async (navbat: string, pipeline: 'lidlar' | 'baza' = 'lidlar') =>
      (await listLeads(tx, { ...parseFilter({ q: 'Navbat regression', navbat }), pipeline }, 1)).rows.map((r) => r.id);
    expect(await get('kechikkan')).toEqual([overdue]);
    expect(await get('bugun')).toEqual([today]);
    expect(await get('keyin')).toEqual([later]);
    expect(await get('rejasiz')).toEqual([without]);
    expect(await get('kechikkan', 'baza')).toEqual([bazaOverdue]);
  });
});


it('matches dashboard waiting count to the new Lidlar list and puts oldest first', async () => {
  await asOwner(database, async (tx) => {
    const actor = (id: string) => tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: id })]);
    const create = async (rpc: 'create_lead' | 'create_baza_lead', phone: string) =>
      (await tx.q<{ r: { id: string } }>(`select public.${rpc}($1) as r`, [{ full_name: 'Dashboard navbati sinovi', phone }]))[0]!.r.id;
    await actor(users.operator);
    const inbox = await create('create_lead', '97 061 42 17');
    const baza = await create('create_baza_lead', '97 061 42 18');
    await actor(users.operator2);
    const other = await create('create_lead', '97 061 42 19');
    await tx.q("update public.leads set created_at = now() - interval '200 days' where id = $1", [inbox]);
    await tx.q("update public.leads set created_at = now() - interval '201 days' where id in ($1,$2)", [baza, other]);
    await actor(users.operator);
    await tx.q('set local role authenticated');
    const { rows, total } = await listLeads(tx, { ...parseFilter({ etap: 'new', tartib: 'oldest' }), pipeline: 'lidlar' }, 1);
    const stats = await newInboxStats(tx);
    expect(stats.waiting).toBe(total);
    expect(stats.oldest).toEqual(rows[0]?.created_at);
    expect(rows[0]?.id).toBe(inbox);
    expect(rows.some((r) => r.id === baza || r.id === other)).toBe(false);
  });
});
