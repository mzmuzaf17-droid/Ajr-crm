import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadNews } from '@/features/notifications/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_SOURCES, DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

/** 18.4 (B4.4): the ROP picks how new leads are given out. */
const ROOM = '00000000-0000-4000-8000-0000000000d0';
const ROP = '00000000-0000-4000-8000-0000000000d1';
const A = '00000000-0000-4000-8000-0000000000d2';
const B = '00000000-0000-4000-8000-0000000000d3';
const C = '00000000-0000-4000-8000-0000000000d4';
const LEFT = '00000000-0000-4000-8000-0000000000d5';
const ADMIN = DEMO_USERS.admin;

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.q(`insert into public.rooms (id, name) values ($1, 'Target xonasi')`, [ROOM]);
    await tx.q(
      `insert into public.users (id, login, full_name, role, room_id, is_active) values
         ($1, 'd-rop', 'Rustam ROP', 'rop', $6, true), ($2, 'd-a', 'Aziza', 'operator', $6, true),
         ($3, 'd-b', 'Bobur', 'operator', $6, true), ($4, 'd-c', 'Charos', 'operator', $6, true),
         ($5, 'd-left', 'Ketgan', 'operator', $6, false)`,
      [ROP, A, B, C, LEFT, ROOM],
    );
  });
});
afterAll(async () => {
  await db?.close();
});

type J = Record<string, unknown>;
const one = async <T>(tx: Tx, sql: string, p: unknown[] = []) => (await tx.q<{ r: T }>(sql, p))[0]!.r;

/** What the rule reads moves into the past (inside one transaction now() stands still). */
const later = (tx: Tx, by = '1 second') =>
  tx.q(
    `with t as (select $1::interval as d),
       r as (update public.rooms set lead_mode_at = lead_mode_at - d from t where lead_mode_at is not null),
       p as (update app_private.lead_portions set started_at = started_at - d from t),
       l as (update public.leads set created_at = created_at - d, assigned_at = assigned_at - d, received_at = received_at - d, closed_at = closed_at - d, stage_changed_at = stage_changed_at - d from t where room_id = $2 returning id),
       e as (update public.lead_events set created_at = created_at - d from t where lead_id in (select id from l))
     update public.orders set confirmed_at = confirmed_at - d, counted_at = counted_at - d from t where lead_id in (select id from l)`,
    [by, ROOM],
  );

/** A call as this person inside the owner's transaction. */
async function as<T>(tx: Tx, uid: string, fn: () => Promise<T>): Promise<T> {
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  await tx.q('set local role authenticated');
  const r = await fn();
  await tx.q('reset role');
  return r;
}
const choose = (tx: Tx, mode: string, leads = 4, sum = 2_500_000, uid = ROP) =>
  as(tx, uid, () =>
    one<number>(tx, 'select public.set_lead_distribution($1, $2, $3, $4) as r', [ROOM, mode, leads, sum]),
  );

let phone = 0;
const nextPhone = () => `+99897${String(++phone).padStart(7, '0')}`;
/** A lead from the site or an ad (webhook); returns its id. */
async function arrives(tx: Tx, source = 'demo-website') {
  await later(tx);
  const r = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
    source,
    { full_name: 'Yangi', phone: nextPhone() },
  ]);
  return r.id as string;
}
const bind = (tx: Tx, room: string | null = ROOM) =>
  tx.q('update public.sources set room_id = $2 where id = $1', [DEMO_SOURCES.website, room]);
const owner = (tx: Tx, id: string) =>
  one<string | null>(tx, 'select owner_id as r from public.leads where id = $1', [id]);
const names: Record<string, string> = { [A]: 'A', [B]: 'B', [C]: 'C' };
async function owners(tx: Tx, n: number) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) out.push(names[(await owner(tx, await arrives(tx))) ?? ''] ?? '-');
  return out;
}
const review = (tx: Tx, lead: string, ok = true, uid = ROP) =>
  as(tx, uid, () =>
    tx.q(
      `select public.review_order(id, $2, jsonb_build_object('expected_version', delivery_version, 'reason', 'phone'))
         from public.orders where lead_id = $1 and status = 'confirmed'`,
      [lead, ok],
    ),
  );
/** The operator writes an order on a client of their own, and the ROP confirms it (B1.4). */
async function sells(tx: Tx, uid: string, total: number, pipeline: 'lidlar' | 'baza' = 'lidlar') {
  const lead = await places(tx, uid, total, pipeline);
  await review(tx, lead);
  return lead;
}
async function places(tx: Tx, uid: string, total: number, pipeline: 'lidlar' | 'baza' = 'lidlar') {
  await later(tx);
  const [product] = await tx.q<{ id: string }>('select id from public.products order by sort limit 1');
  return as(tx, uid, async () => {
    const lead = await one<J>(
      tx,
      `select public.${pipeline === 'baza' ? 'create_baza_lead' : 'create_lead'}($1) as r`,
      [{ full_name: 'O‘zining mijozi', phone: nextPhone() }],
    );
    await tx.q('select public.change_stage($1, $2, $3)', [
      lead.id,
      'confirmed',
      { order: { total, items: [{ product_id: product!.id, qty: 1 }] } },
    ]);
    return lead.id as string;
  });
}
type Row = { name: string; today: number; given: number; sold: number; ready: boolean; off_until: string | null };
const panel = (tx: Tx, uid = ROP) =>
  as(tx, uid, () =>
    one<{ mode: string; chosen: boolean; leads: number; sum: number; waiting: number; operators: Row[] }>(
      tx,
      'select public.lead_distribution($1) as r',
      [ROOM],
    ),
  );

describe('before the ROP chooses', () => {
  it('nothing changes: several operators — by hand; the only operator gets the lead', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      expect(await owners(tx, 2)).toEqual(['-', '-']);
      expect(await panel(tx)).toMatchObject({ mode: 'manual', chosen: false, leads: 4, sum: 2_500_000 });
      await tx.q('update public.users set is_active = false where id = any($1)', [[B, C]]);
      expect(await owners(tx, 1)).toEqual(['A']);
      expect(await panel(tx)).toMatchObject({ mode: 'auto', chosen: false });
      // The ROP of a one-operator room may still take it into their own hands.
      await choose(tx, 'manual');
      expect(await owners(tx, 1)).toEqual(['-']);
      expect(await panel(tx)).toMatchObject({ mode: 'manual', chosen: true });
    });
  });
});

describe('by hand', () => {
  it('leads wait for the ROP', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'manual');
      expect(await owners(tx, 3)).toEqual(['-', '-', '-']);
    });
  });
});

describe('automatic', () => {
  it('goes to the active operator with the fewest new leads today; the call task and the history follow', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      const got = await owners(tx, 7);
      expect(got.slice(0, 3).sort()).toEqual(['A', 'B', 'C']);
      expect(got.slice(3, 6)).toEqual(got.slice(0, 3));
      const id = await arrives(tx);
      const to = await owner(tx, id);
      expect(await one(tx, 'select assignee_id as r from public.tasks where lead_id = $1', [id])).toBe(to);
      const [e] = await tx.q<J>(
        `select actor_id, note, data from public.lead_events where lead_id = $1 and kind = 'assigned'`,
        [id],
      );
      expect(e).toMatchObject({ actor_id: null, data: { to, reason: 'Avtomatik taqsimlandi' } });
      expect(e!.note).toMatch(/^(Aziza|Bobur|Charos)$/);
    });
  });

  it('counts today only, and not the leads an operator typed in', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      await owners(tx, 3);
      await sells(tx, A, 100_000);
      await sells(tx, A, 100_000);
      expect((await panel(tx)).operators.map((o) => o.today)).toEqual([1, 1, 1]);
      await later(tx, '1 day');
      expect((await panel(tx)).operators.map((o) => o.today)).toEqual([0, 0, 0]);
    });
  });

  it('leads that waited before the choice stay with the ROP', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const old = await arrives(tx);
      await later(tx);
      expect(await choose(tx, 'auto')).toBe(0);
      const fresh = await arrives(tx);
      expect(await owner(tx, old)).toBeNull();
      expect(await owner(tx, fresh)).not.toBeNull();
    });
  });

  it('a lead the ROP adds follows the rule, an operator keeps their own, a Baza card stays with the ROP', async () => {
    await asOwner(db, async (tx) => {
      await choose(tx, 'auto');
      const add = (uid: string, fn: string) =>
        as(tx, uid, () => one<J>(tx, `select public.${fn}($1) as r`, [{ full_name: 'Qo‘lda', phone: nextPhone() }]));
      expect(names[(await owner(tx, (await add(ROP, 'create_lead')).id as string))!]).toBeTruthy();
      expect(await owner(tx, (await add(B, 'create_lead')).id as string)).toBe(B);
      expect(await owner(tx, (await add(ROP, 'create_baza_lead')).id as string)).toBeNull();
    });
  });

  it('nobody active: the lead waits and is given with the next one', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      await tx.q('update public.users set is_active = false where id = any($1)', [[A, B, C]]);
      const first = await arrives(tx);
      expect(await owner(tx, first)).toBeNull();
      await tx.q('update public.users set is_active = true where id = $1', [B]);
      const second = await arrives(tx);
      expect([await owner(tx, first), await owner(tx, second)]).toEqual([B, B]);
    });
  });
});

describe('by result', () => {
  it('N leads each; the next N after orders of S, new leads and Baza together', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await sells(tx, A, 9_000_000); // before the leads: does not count
      await later(tx);
      await choose(tx, 'quota', 2, 1_000_000);
      expect((await owners(tx, 6)).sort()).toEqual(['A', 'A', 'B', 'B', 'C', 'C']);
      const w1 = await arrives(tx);
      const w2 = await arrives(tx);
      const w3 = await arrives(tx);
      expect([await owner(tx, w1), await owner(tx, w2)]).toEqual([null, null]);
      expect(await panel(tx)).toMatchObject({ mode: 'quota', waiting: 3 });

      await sells(tx, A, 600_000);
      expect(await owner(tx, w1)).toBeNull();
      expect((await panel(tx)).operators[0]).toMatchObject({ name: 'Aziza', given: 2, sold: 600_000, ready: false });

      // Reaches 1 000 000 with an old client: the oldest waiting leads come at once, no more than N.
      await sells(tx, A, 400_000, 'baza');
      expect([await owner(tx, w1), await owner(tx, w2), await owner(tx, w3)]).toEqual([A, A, null]);
      expect(await one(tx, 'select assignee_id as r from public.tasks where lead_id = $1', [w1])).toBe(A);
      expect(
        await one(
          tx,
          `select data ->> 'reason' as r from public.lead_events where lead_id = $1 and kind = 'assigned'`,
          [w1],
        ),
      ).toBe('Samaradorlik bo‘yicha taqsimlandi');

      // The count starts again from zero.
      await later(tx);
      expect((await panel(tx)).operators[0]).toMatchObject({ given: 2, sold: 0, ready: false });
      await sells(tx, A, 999_999);
      expect(await owner(tx, w3)).toBeNull();
      await sells(tx, B, 1_000_000);
      expect(await owner(tx, w3)).toBe(B);
    });
  });

  it('reaching the sum early does not cut the current N short', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await tx.q('update public.users set is_active = false where id = any($1)', [[B, C]]);
      await choose(tx, 'quota', 3, 500_000);
      expect(await owners(tx, 1)).toEqual(['A']);
      await sells(tx, A, 500_000);
      expect(await owners(tx, 6)).toEqual(['A', 'A', 'A', 'A', 'A', '-']);
    });
  });

  it('an order counts when the ROP confirms it, and only once if it was corrected later', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'quota', 1, 500_000);
      expect(await owners(tx, 3)).toEqual(['A', 'B', 'C']);
      const lead = await places(tx, A, 500_000);
      expect(await owner(tx, await arrives(tx))).toBeNull();
      // The waiting lead goes to A at the moment of the confirmation.
      await review(tx, lead);
      expect((await panel(tx)).operators.find((o) => o.name === 'Aziza')).toMatchObject({ given: 1, sold: 0 });
      await later(tx);
      await review(tx, lead, false);
      await as(tx, A, () =>
        tx.q(
          `select public.update_order(o.id, jsonb_build_object('expected_version', o.delivery_version, 'total', o.total,
             'items', jsonb_build_array(jsonb_build_object('product_id', i.product_id, 'qty', i.qty))))
             from public.orders o join public.order_items i on i.order_id = o.id where o.lead_id = $1`,
          [lead],
        ),
      );
      await review(tx, lead);
      expect((await panel(tx)).operators.find((o) => o.name === 'Aziza')).toMatchObject({ given: 1, sold: 0 });
    });
  });

  it('a canceled order does not count', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'quota', 1, 500_000);
      await owners(tx, 3);
      const lead = await sells(tx, A, 500_000);
      expect((await panel(tx)).operators[0]).toMatchObject({ sold: 500_000, ready: true });
      await as(tx, ADMIN, () =>
        tx.q(`select public.change_stage($1, 'refused', '{"reason": "expensive"}'::jsonb)`, [lead]),
      );
      expect((await panel(tx)).operators[0]).toMatchObject({ sold: 0, ready: false });
      expect(await owners(tx, 1)).toEqual(['-']);
    });
  });

  it('changing only a number keeps the count and gives waiting leads at once; changing the way starts again', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'quota', 1, 2_000_000);
      await owners(tx, 3);
      const w1 = await arrives(tx);
      await sells(tx, C, 700_000);
      expect(await owner(tx, w1)).toBeNull();
      await later(tx);
      expect(await choose(tx, 'quota', 1, 700_000)).toBe(1);
      expect(await owner(tx, w1)).toBe(C);

      expect(await owners(tx, 1)).toEqual(['-']);
      await later(tx);
      await choose(tx, 'manual');
      await later(tx);
      expect(await choose(tx, 'quota', 1, 700_000)).toBe(0);
      expect((await panel(tx)).operators.map((o) => [o.given, o.sold, o.ready])).toEqual([
        [0, 0, true],
        [0, 0, true],
        [0, 0, true],
      ]);
    });
  });

  it('a new lead the ROP gives by hand counts; one moved from a colleague or taken back does not', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const waiting = await arrives(tx);
      await later(tx);
      await choose(tx, 'quota', 2, 1_000_000);
      const give = (lead: string, to: string) =>
        as(tx, ROP, () => tx.q('select public.assign_leads($1::uuid[], $2)', [[lead], to]));
      const given = async () => (await panel(tx)).operators.map((o) => o.given);
      await give(waiting, A);
      expect(await given()).toEqual([1, 0, 0]);
      await later(tx);
      await give(waiting, B);
      expect(await given()).toEqual([0, 0, 0]);
    });
  });
});

describe('Excel import', () => {
  const rows = (stages: string[]) =>
    JSON.stringify(
      stages.map((stage, i) => ({
        row: i + 2,
        full_name: `Excel ${i}`,
        phone: nextPhone(),
        stage,
        date: '2026-01-10',
      })),
    );
  const split = async (tx: Tx) =>
    (
      await tx.q<{ stage: string; who: string | null; n: number }>(
        `select l.stage, u.full_name as who, count(*)::int as n from public.leads l left join public.users u on u.id = l.owner_id
          where l.room_id = $1 group by 1, 2 order by 1, 2`,
        [ROOM],
      )
    ).map((r) => `${r.stage} ${r.who ?? '-'} ${r.n}`);

  it('open leads are given out by the rule even with an old date; closed ones are not', async () => {
    await asOwner(db, async (tx) => {
      await choose(tx, 'auto');
      const r = await as(tx, ROP, () =>
        one<J>(tx, 'select public.import_leads($1::jsonb) as r', [
          rows(['new', 'new', 'new', 'new', 'callback', 'callback', 'refused']),
        ]),
      );
      expect(r).toMatchObject({ created: 7, errors: [] });
      const got = await split(tx);
      expect(got.at(-1)).toBe('refused - 1');
      expect((await panel(tx)).operators.map((o) => o.today)).toEqual([2, 2, 2]);
      expect(
        await one(
          tx,
          `select count(*)::int as r from public.tasks t join public.leads l on l.id = t.lead_id
            where l.room_id = $1 and t.done_at is null and t.canceled_at is null and t.assignee_id is distinct from l.owner_id`,
          [ROOM],
        ),
      ).toBe(0);
    });
  });

  it('by result: nobody gets more than N', async () => {
    await asOwner(db, async (tx) => {
      await choose(tx, 'quota', 1, 1_000_000);
      await as(tx, ROP, () =>
        tx.q('select public.import_leads($1::jsonb)', [rows(['new', 'new', 'new', 'new', 'new'])]),
      );
      expect(await split(tx)).toEqual(['new Aziza 1', 'new Bobur 1', 'new Charos 1', 'new - 2']);
    });
  });

  it('leads with an old date that had to wait are given as soon as somebody reaches the sum', async () => {
    await asOwner(db, async (tx) => {
      await choose(tx, 'quota', 1, 1_000_000);
      await later(tx);
      await as(tx, ROP, () =>
        tx.q('select public.import_leads($1::jsonb)', [rows(['new', 'new', 'new', 'new', 'new'])]),
      );
      await sells(tx, B, 1_000_000);
      expect(await panel(tx)).toMatchObject({ waiting: 1 });
      expect((await split(tx)).filter((r) => r.startsWith('new'))).toEqual([
        'new Aziza 1',
        'new Bobur 2',
        'new Charos 1',
        'new - 1',
      ]);
    });
  });

  it('before the choice: the only operator gets every imported lead, as today', async () => {
    await asOwner(db, async (tx) => {
      await tx.q('update public.users set is_active = false where id = any($1)', [[B, C]]);
      await as(tx, ROP, () => tx.q('select public.import_leads($1::jsonb)', [rows(['new', 'refused'])]));
      expect(await split(tx)).toEqual(['new Aziza 1', 'refused Aziza 1']);
    });
  });
});

describe('an ad brings leads to its own room', () => {
  const save = (tx: Tx, uid: string, p: J) =>
    as(tx, uid, () => tx.q('select public.admin_save_source($1)', [{ id: DEMO_SOURCES.website, name: 'Sayt', ...p }]));
  const roomOf = async (tx: Tx) =>
    one<string>(tx, 'select room_id as r from public.leads where id = $1', [await arrives(tx)]);

  it('the admin binds the source; without a room or with a closed one the first active room gets the lead', async () => {
    await asOwner(db, async (tx) => {
      expect(await roomOf(tx)).toBe(DEMO_ROOM);
      await save(tx, ADMIN, { room_id: ROOM });
      expect(await roomOf(tx)).toBe(ROOM);
      // Other fields can be saved without touching the room.
      await save(tx, ADMIN, { name: 'Sayt 2' });
      expect(await roomOf(tx)).toBe(ROOM);
      expect(
        await as(tx, ADMIN, () =>
          one(tx, 'select room_id as r from public.sources where id = $1', [DEMO_SOURCES.website]),
        ),
      ).toBe(ROOM);
      await tx.q('update public.rooms set is_active = false where id = $1', [ROOM]);
      expect(await roomOf(tx)).toBe(DEMO_ROOM);
      await tx.q('update public.rooms set is_active = true where id = $1', [ROOM]);
      await save(tx, ADMIN, { room_id: '' });
      expect(await roomOf(tx)).toBe(DEMO_ROOM);
    });
  });

  it('a client with an open card in another room: the application is written on that card, nothing else changes', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx, null);
      const [number, other] = [nextPhone(), nextPhone()];
      const sent = (full: string, p: J) =>
        one<J>(tx, 'select public.ingest_lead($1, $2) as r', ['demo-website', { full_name: full, ...p }]);
      const card = (await sent('Ismsiz', { phone: number })).id as string;
      await tx.q('select public.ingest_lead($1, $2)', ['demo-website', { full_name: 'Boshqa', phone: other }]);
      await as(tx, DEMO_USERS.rop, () =>
        tx.q('select public.assign_leads($1::uuid[], $2)', [[card], DEMO_USERS.operator]),
      );
      const state = () =>
        tx.q<J>(
          `select l.room_id, l.owner_id, l.stage, l.stage_version, l.product_id, l.source_id, l.note, c.full_name, c.region, c.address,
             (select count(*)::int from public.leads x where x.customer_id = c.id) as leads,
             (select count(*)::int from public.tasks t where t.lead_id = l.id) as tasks
           from public.leads l join public.customers c on c.id = l.customer_id where l.id = $1`,
          [card],
        );
      const repeats = () =>
        tx.q<J>(
          `select actor_id, note, data ->> 'source_id' as source from public.lead_events where lead_id = $1 and kind = 'repeat'`,
          [card],
        );
      const before = await state();
      expect(await repeats()).toEqual([]);

      await save(tx, ADMIN, { room_id: ROOM });
      await choose(tx, 'auto');
      const r = await sent('Yangi ism', {
        phone: number,
        note: 'Yana qiziqdim',
        region: 'Buxoro',
        address: 'Navoiy 1',
      });
      // The ad's room learns only that the number is known: no id of a card it may not see.
      expect(r).toEqual({ duplicate: true, repeat: true });
      expect(await repeats()).toEqual([{ actor_id: null, note: 'Yana qiziqdim', source: DEMO_SOURCES.website }]);
      expect(await state()).toEqual(before);

      const seen = (uid: string) =>
        as(tx, uid, () => tx.q(`select id from public.lead_events where lead_id = $1 and kind = 'repeat'`, [card]));
      expect(await seen(DEMO_USERS.operator)).toHaveLength(1);
      expect(await seen(DEMO_USERS.rop)).toHaveLength(1);
      expect(await seen(ROP)).toEqual([]);
      expect(await seen(A)).toEqual([]);
    });
  });

  it('no record on a closed card, on a Baza card, or when an employee of the other room types the number', async () => {
    const repeats = (tx: Tx, number: string) =>
      one<number>(
        tx,
        `select count(*)::int as r from public.lead_events e join public.leads l on l.id = e.lead_id
           join public.customers c on c.id = l.customer_id where c.phone_e164 = $1 and e.kind = 'repeat'`,
        [number],
      );
    const make = (tx: Tx, fn: string, number: string) =>
      as(tx, DEMO_USERS.operator, () =>
        one<J>(tx, `select public.${fn}($1) as r`, [{ full_name: 'Mijoz', phone: number }]),
      );
    const applies = (tx: Tx, number: string) =>
      one<J>(tx, 'select public.ingest_lead($1, $2) as r', ['demo-website', { full_name: 'Mijoz', phone: number }]);

    await asOwner(db, async (tx) => {
      await bind(tx);
      const [closed, baza] = [nextPhone(), nextPhone()];
      const old = await make(tx, 'create_lead', closed);
      await as(tx, DEMO_USERS.operator, () =>
        tx.q(`select public.change_stage($1, 'refused', '{"reason": "expensive"}'::jsonb)`, [old.id]),
      );
      await make(tx, 'create_baza_lead', baza);
      for (const number of [closed, baza]) {
        // Nobody works with this client in Lidlar now: the ad's room gets a new lead.
        const r = await applies(tx, number);
        expect(r).toMatchObject({ duplicate: false });
        expect(await one(tx, 'select room_id as r from public.leads where id = $1', [r.id])).toBe(ROOM);
        expect(await repeats(tx, number)).toBe(0);
      }
    });

    await asOwner(db, async (tx) => {
      const number = nextPhone();
      await make(tx, 'create_lead', number);
      await tx.exec('savepoint typed');
      await expect(
        as(tx, B, () => tx.q('select public.create_lead($1)', [{ full_name: 'Mijoz', phone: number }])),
      ).rejects.toThrow(/DUPLICATE/);
      await tx.exec('rollback to savepoint typed');
      await tx.q('reset role');
      expect(await repeats(tx, number)).toBe(0);
    });
  });

  it('only the admin binds, and only to an active room', async () => {
    for (const uid of [ROP, A])
      await asOwner(db, async (tx) => {
        await expect(save(tx, uid, { room_id: ROOM })).rejects.toThrow(/FORBIDDEN/);
      });
    await asOwner(db, async (tx) => {
      await tx.q('update public.rooms set is_active = false where id = $1', [ROOM]);
      await expect(save(tx, ADMIN, { room_id: ROOM })).rejects.toThrow(/BAD_ROOM/);
    });
  });
});

describe('a client applies again through an ad: the operator calls today', () => {
  const OP = DEMO_USERS.operator;
  // Each one is a new application: the same one sent again is ignored (18.5).
  let sent = 0;
  const applies = (tx: Tx, number: string) =>
    tx.q('select public.ingest_lead($1, $2)', [
      'demo-website',
      { full_name: 'Mijoz', phone: number, external_id: `ariza-${++sent}`, note: `${sent}-ariza` },
    ]);
  /** The operator's client in "Qayta aloqa" with the next call at this SQL time. */
  async function client(tx: Tx, due: string) {
    const number = nextPhone();
    const id = await as(tx, OP, async () => {
      const r = await one<J>(tx, 'select public.create_lead($1) as r', [{ full_name: 'Mijoz', phone: number }]);
      await tx.q(
        `select public.change_stage($1, 'callback', jsonb_build_object('due_at', now() + interval '3 days'))`,
        [r.id],
      );
      return r.id as string;
    });
    await tx.q(`update public.tasks set due_at = ${due} where lead_id = $1 and done_at is null`, [id]);
    return { id, number };
  }
  const open = (tx: Tx, id: string) =>
    tx.q<J>(
      `select kind, assignee_id as who, due_at = now() as due_now, due_at < app_private.local_at(1, 0) as today
         from public.tasks where lead_id = $1 and done_at is null and canceled_at is null order by kind`,
      [id],
    );
  const history = (tx: Tx, id: string) =>
    tx.q<J>(
      `select actor_id, data ->> 'title' as title, (data ->> 'from')::timestamptz > (data ->> 'due_at')::timestamptz as earlier
         from public.lead_events where lead_id = $1 and kind = 'task_created'`,
      [id],
    );

  for (const [where, room] of [
    ['another room', ROOM],
    ['the same room', null],
  ] as const)
    it(`a call planned for a later day moves to now, once (the ad of ${where})`, async () => {
      await asOwner(db, async (tx) => {
        await bind(tx, room);
        const c = await client(tx, 'app_private.local_at(1, 0)');
        expect(await open(tx, c.id)).toEqual([{ kind: 'callback', who: OP, due_now: false, today: false }]);
        await applies(tx, c.number);
        expect(await open(tx, c.id)).toEqual([{ kind: 'callback', who: OP, due_now: true, today: true }]);
        await applies(tx, c.number);
        expect(await open(tx, c.id)).toHaveLength(1);
        expect(await history(tx, c.id)).toEqual([{ actor_id: null, title: 'callback', earlier: true }]);
      });
    });

  it('a call already planned for today keeps its time', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const c = await client(tx, `app_private.local_at(1, 0) - interval '1 second'`);
      await applies(tx, c.number);
      expect(await open(tx, c.id)).toEqual([{ kind: 'callback', who: OP, due_now: false, today: true }]);
      expect(await history(tx, c.id)).toEqual([]);
    });
  });

  it('no call planned, only another task: a call is added for the owner', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const c = await client(tx, `now() + interval '5 days'`);
      await tx.q(
        `update public.tasks set kind = 'other', title = 'Hujjat yuborish' where lead_id = $1 and done_at is null`,
        [c.id],
      );
      await applies(tx, c.number);
      expect(await open(tx, c.id)).toEqual([
        { kind: 'callback', who: OP, due_now: true, today: true },
        { kind: 'other', who: OP, due_now: false, today: false },
      ]);
      expect(await history(tx, c.id)).toHaveLength(1);
    });
  });

  it('the open card is locked softly: moving its task at the same moment must not deadlock', async () => {
    // PGlite has one connection, so the race itself cannot run here; this guards the next copy of ingest().
    await asOwner(db, async (tx) => {
      const body = await one<string>(
        tx,
        `select pg_get_functiondef('app_private.ingest(uuid, jsonb, uuid, text, boolean)'::regprocedure) as r`,
      );
      expect(body).toMatch(/into v_open from public\.leads[\s\S]*?\n\s*for no key update;\s*if v_open\.id/);
    });
  });

  it('the operator who types the number again is already with the client: the plan stays', async () => {
    await asOwner(db, async (tx) => {
      const c = await client(tx, `now() + interval '5 days'`);
      await as(tx, OP, () => tx.q('select public.create_lead($1)', [{ full_name: 'Mijoz', phone: c.number }]));
      expect(await open(tx, c.id)).toEqual([{ kind: 'callback', who: OP, due_now: false, today: false }]);
    });
  });
});

describe('a number closed as Spam applies again (18.5): a new lead with a note, for somebody new', () => {
  /** An application of this number; time passes before it, so it is never the same one sent again. */
  const applies = async (tx: Tx, number: string) => {
    await later(tx);
    const r = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
      'demo-website',
      { full_name: 'Mijoz', phone: number, note: 'Narxi qancha?' },
    ]);
    return r.id as string;
  };
  const closes = (tx: Tx, uid: string, id: string, stage = 'invalid', reason = 'wrong_number') =>
    as(tx, uid, () => tx.q('select public.change_stage($1, $2, $3)', [id, stage, { reason }]));
  const notes = async (tx: Tx, id: string) =>
    (
      await tx.q<{ note: string; actor_id: string | null }>(
        `select note, actor_id from public.lead_events where lead_id = $1 and kind = 'note' order by id`,
        [id],
      )
    ).map((n) => [n.note, n.actor_id]);
  /** A's client, closed as Spam. */
  async function spam(tx: Tx, reason = 'wrong_number') {
    const number = nextPhone();
    const id = await applies(tx, number);
    if ((await owner(tx, id)) !== A) {
      await tx.q('update public.leads set owner_id = $2 where id = $1', [id, A]);
      await tx.q('update public.tasks set assignee_id = $2 where lead_id = $1', [id, A]);
    }
    await closes(tx, A, id, 'invalid', reason);
    return { id, number };
  }
  const today = (tx: Tx) => one<string>(tx, `select to_char(now() at time zone 'Asia/Tashkent', 'DD.MM.YYYY') as r`);

  it('the note says it was Spam, why, when and whose card it was', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      for (const [reason, label] of [
        ['wrong_number', 'noto‘g‘ri raqam'],
        ['duplicate', 'dubl'],
      ] as const) {
        const { id, number } = await spam(tx, reason);
        const again = await applies(tx, number);
        expect(again).not.toBe(id);
        expect(await notes(tx, again)).toEqual([[`Oldin Spam bo‘lgan: ${label} (${await today(tx)}, Aziza)`, null]]);
        expect(await notes(tx, id)).toEqual([]);
      }
    });
  });

  it('the card was in another room: its operator is not named', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await bind(tx, DEMO_ROOM);
      const again = await applies(tx, number);
      expect(await notes(tx, again)).toEqual([[`Oldin Spam bo‘lgan: noto‘g‘ri raqam (${await today(tx)})`, null]]);
    });
  });

  it('automatic: goes to an operator who has not had this client, while there is one', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await choose(tx, 'auto');
      // A has the fewest leads today, but it was A's Spam.
      await tx.q('update public.users set is_active = false where id = $1', [A]);
      await owners(tx, 4);
      await tx.q('update public.users set is_active = true where id = $1', [A]);
      const second = await applies(tx, number);
      const who = (await owner(tx, second))!;
      expect([B, C]).toContain(who);
      expect(await one(tx, 'select assignee_id as r from public.tasks where lead_id = $1', [second])).toBe(who);
      // An ordinary lead still goes to A.
      expect(await owners(tx, 1)).toEqual(['A']);

      await closes(tx, who, second);
      const third = await applies(tx, number);
      expect(await owner(tx, third)).toBe(who === B ? C : B);
      // Everybody in the room has had this client: the usual turn.
      await closes(tx, who === B ? C : B, third);
      expect(await owner(tx, await applies(tx, number))).not.toBeNull();
    });
  });

  it('by result: only the old operator has a turn — this lead waits for somebody else, the others do not', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await later(tx);
      await choose(tx, 'quota', 1, 500_000);
      await tx.q('update public.users set is_active = false where id = $1', [A]);
      await owners(tx, 2);
      await tx.q('update public.users set is_active = true where id = $1', [A]);
      const again = await applies(tx, number);
      expect(await owner(tx, again)).toBeNull();
      expect(await owners(tx, 1)).toEqual(['A']);
      await sells(tx, A, 500_000);
      expect(await owner(tx, again)).toBeNull();
      await sells(tx, B, 500_000);
      expect(await owner(tx, again)).toBe(B);
    });
  });

  it('by hand: waits for the ROP, who may give it to anybody', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await choose(tx, 'manual');
      const again = await applies(tx, number);
      expect(await owner(tx, again)).toBeNull();
      expect(await notes(tx, again)).toHaveLength(1);
      await as(tx, ROP, () => tx.q('select public.assign_leads($1::uuid[], $2)', [[again], A]));
      expect(await owner(tx, again)).toBe(A);
    });
  });

  it('the only operator of the room gets it: a client is not left without anybody', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await tx.q('update public.users set is_active = false where id = any($1)', [[B, C]]);
      expect(await owner(tx, await applies(tx, number))).toBe(A);
      const other = await spam(tx);
      await choose(tx, 'auto');
      expect(await owner(tx, await applies(tx, other.number))).toBe(A);
    });
  });

  it('typed in by an employee: the note is there, the operator keeps the lead', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      const r = await as(tx, A, () =>
        one<J>(tx, 'select public.create_lead($1) as r', [{ full_name: 'Mijoz', phone: number }]),
      );
      expect(await owner(tx, r.id as string)).toBe(A);
      expect(await notes(tx, r.id as string)).toHaveLength(1);
    });
  });

  it('only when the last card was Spam: not after a refusal, not after Spam that was followed by another card', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const number = nextPhone();
      const first = await applies(tx, number);
      await closes(tx, ADMIN, first, 'refused', 'expensive');
      const second = await applies(tx, number);
      expect(await notes(tx, second)).toEqual([]);
      await closes(tx, ADMIN, second);
      const third = await applies(tx, number);
      expect(await notes(tx, third)).toHaveLength(1);
      await closes(tx, ADMIN, third, 'refused', 'expensive');
      expect(await notes(tx, await applies(tx, number))).toEqual([]);
    });
  });

  it('a Baza card after the Spam one, open or sold: no note, and the usual turn', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      await choose(tx, 'auto');
      await tx.q('update public.users set is_active = false where id = $1', [A]);
      await owners(tx, 4);
      await tx.q('update public.users set is_active = true where id = $1', [A]);
      await later(tx);
      const baza = await as(tx, A, () =>
        one<J>(tx, 'select public.create_baza_lead($1) as r', [{ full_name: 'Mijoz', phone: number }]),
      );
      const open = await applies(tx, number);
      expect(await notes(tx, open)).toEqual([]);
      expect(await owner(tx, open)).toBe(A);

      await closes(tx, A, open);
      await later(tx);
      await closes(tx, A, baza.id as string, 'refused', 'expensive');
      expect(await notes(tx, await applies(tx, number))).toEqual([]);
    });
  });

  it('a Baza card closed as Spam counts as well', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const number = nextPhone();
      const baza = await as(tx, A, () =>
        one<J>(tx, 'select public.create_baza_lead($1) as r', [{ full_name: 'Mijoz', phone: number }]),
      );
      await closes(tx, A, baza.id as string);
      await choose(tx, 'auto');
      const again = await applies(tx, number);
      expect(await notes(tx, again)).toHaveLength(1);
      expect([B, C]).toContain(await owner(tx, again));
    });
  });

  it('an old Spam row from Excel: its own date decides which card was the last', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const imports = (number: string) =>
        as(tx, ROP, () =>
          tx.q('select public.import_leads($1::jsonb)', [
            [{ full_name: 'Mijoz', phone: number, stage: 'invalid', date: '2025-01-10' }],
          ]),
        );
      const known = nextPhone();
      await closes(tx, ADMIN, await applies(tx, known), 'refused', 'expensive');
      await later(tx);
      await imports(known);
      expect(await notes(tx, await applies(tx, known))).toEqual([]);

      const other = nextPhone();
      await imports(other);
      expect((await notes(tx, await applies(tx, other)))[0]![0]).toContain('10.01.2025');
    });
  });

  it('a Baza card gets no note', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      const { number } = await spam(tx);
      const r = await as(tx, A, () =>
        one<J>(tx, 'select public.create_baza_lead($1) as r', [{ full_name: 'Mijoz', phone: number }]),
      );
      expect(await notes(tx, r.id as string)).toEqual([]);
    });
  });
});

/** Off through this day (0 — today), or back at work (null); returns how many waiting leads were given at once. */
const off = (tx: Tx, who: string, days: number | null, uid = ROP) =>
  as(tx, uid, () =>
    one<number>(tx, `select public.set_operator_off($1, (now() at time zone 'Asia/Tashkent')::date + $2::int) as r`, [
      who,
      days,
    ]),
  );

describe('a day off (B4.4: only to operators who are at work)', () => {
  it('automatic: gets no new lead until back; keeps the clients they have', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      const first = await arrives(tx);
      expect(await owner(tx, first)).toBe(A);
      await off(tx, A, 0);
      expect(await owner(tx, first)).toBe(A);
      expect(await owners(tx, 4)).toEqual(['B', 'C', 'B', 'C']);
      const row = (await panel(tx)).operators.find((o) => o.name === 'Aziza')!;
      const [today] = await tx.q<{ d: string }>(`select (now() at time zone 'Asia/Tashkent')::date::text as d`);
      expect(row.off_until).toBe(today!.d);
      await off(tx, A, null);
      expect((await panel(tx)).operators.find((o) => o.name === 'Aziza')!.off_until).toBeNull();
      expect(await owners(tx, 1)).toEqual(['A']);
    });
  });

  it('ends by itself: the last day off was yesterday', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      await tx.q(`update public.users set off_until = (now() at time zone 'Asia/Tashkent')::date - 1 where id = $1`, [
        A,
      ]);
      expect(await owners(tx, 1)).toEqual(['A']);
      expect((await panel(tx)).operators.find((o) => o.name === 'Aziza')!.off_until).toBeNull();
    });
  });

  it('by result: the lead waits for somebody at work, and is given at once to the one who comes back', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'quota', 1, 500_000);
      await off(tx, C, 3);
      expect(await owners(tx, 2)).toEqual(['A', 'B']);
      const waits = await arrives(tx);
      expect(await owner(tx, waits)).toBeNull();
      expect(await off(tx, C, null)).toBe(1);
      expect(await owner(tx, waits)).toBe(C);
    });
  });

  describe('the last day off is over: the lead that waited goes to them as soon as somebody opens the CRM', () => {
    const over = (tx: Tx, who: string) =>
      tx.q(`update public.users set off_until = (now() at time zone 'Asia/Tashkent')::date - 1 where id = $1`, [who]);
    const opens = (tx: Tx, uid: string) => as(tx, uid, () => one<number>(tx, 'select public.end_days_off() as r'));
    /** Everybody at work has their one lead, Charos is off until yesterday, one more lead waits. */
    async function waiting(tx: Tx) {
      await bind(tx);
      await choose(tx, 'quota', 1, 500_000);
      await off(tx, C, 3);
      expect(await owners(tx, 2)).toEqual(['A', 'B']);
      const id = await arrives(tx);
      expect(await owner(tx, id)).toBeNull();
      return id;
    }

    it.each([
      ['the operator who came back', C],
      ['a colleague', A],
      ['the ROP', ROP],
      ['the admin', ADMIN],
    ])('%s', async (_, uid) => {
      await asOwner(db, async (tx) => {
        const id = await waiting(tx);
        expect(await opens(tx, uid)).toBe(0); // still off
        expect(await owner(tx, id)).toBeNull();
        await over(tx, C);
        expect(await opens(tx, uid)).toBe(1);
        expect(await owner(tx, id)).toBe(C);
        // Once is enough.
        expect(await one(tx, 'select off_until as r from public.users where id = $1', [C])).toBeNull();
        expect(await opens(tx, uid)).toBe(0);
      });
    });

    it('any page does it before it counts the new leads', async () => {
      await asOwner(db, async (tx) => {
        const id = await waiting(tx);
        await over(tx, C);
        const news = await as(tx, C, () => loadNews(tx, { id: C, role: 'operator' }, []));
        expect(news.leads.map((l) => l.id)).toEqual([id]);
      });
    });

    it('not from another room; the logistics and a person who left may not', async () => {
      await asOwner(db, async (tx) => {
        const id = await waiting(tx);
        await over(tx, C);
        expect(await opens(tx, DEMO_USERS.rop)).toBe(0);
        expect(await opens(tx, DEMO_USERS.operator)).toBe(0);
        expect(await owner(tx, id)).toBeNull();
      });
      for (const uid of [DEMO_USERS.logistics, LEFT])
        await asOwner(db, async (tx) => {
          await expect(opens(tx, uid)).rejects.toThrow(/FORBIDDEN|UNAUTHORIZED|AUTH/);
        });
    });

    it('by hand: the ROP gives the leads, nothing moves by itself', async () => {
      await asOwner(db, async (tx) => {
        await bind(tx);
        await choose(tx, 'manual');
        const id = await arrives(tx);
        await over(tx, C);
        expect(await opens(tx, C)).toBe(0);
        expect(await owner(tx, id)).toBeNull();
      });
    });
  });

  it('everybody is off: the usual turn, a client is not left without anybody', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'auto');
      for (const who of [A, B, C]) await off(tx, who, 0);
      expect(await owners(tx, 3)).toEqual(['A', 'B', 'C']);
    });
  });

  it('a former Spam client does not wait for a new operator who is off', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      await choose(tx, 'manual');
      const number = nextPhone();
      const applies = async () => {
        await later(tx);
        const r = await one<J>(tx, 'select public.ingest_lead($1, $2) as r', [
          'demo-website',
          { full_name: 'Mijoz', phone: number },
        ]);
        return r.id as string;
      };
      const first = await applies();
      await as(tx, ROP, () => tx.q('select public.assign_leads($1::uuid[], $2)', [[first], A]));
      await as(tx, A, () => tx.q(`select public.change_stage($1, 'invalid', '{"reason": "wrong_number"}')`, [first]));
      await later(tx);
      await choose(tx, 'auto');
      await off(tx, B, 5);
      await off(tx, C, 5);
      expect(await owner(tx, await applies())).toBe(A);
    });
  });

  it('by hand and before the choice nothing changes', async () => {
    await asOwner(db, async (tx) => {
      await bind(tx);
      expect(await off(tx, A, 0)).toBe(0);
      expect(await owners(tx, 1)).toEqual(['-']);
      await tx.q('update public.users set is_active = false where id = any($1)', [[B, C]]);
      expect(await owners(tx, 1)).toEqual(['A']);
    });
  });

  it('the ROP of the room or the admin; from today, up to 60 days; an active operator only', async () => {
    await asOwner(db, async (tx) => {
      expect(await off(tx, A, 60, ADMIN)).toBe(0);
    });
    for (const [who, days, uid, code] of [
      [A, 0, A, /FORBIDDEN/],
      [A, 0, DEMO_USERS.rop, /FORBIDDEN/],
      [A, 0, LEFT, /FORBIDDEN|UNAUTHORIZED|AUTH/],
      [A, -1, ROP, /BAD_DATE/],
      [A, 61, ROP, /BAD_DATE/],
      [LEFT, 0, ROP, /FORBIDDEN/],
      [LEFT, 0, ADMIN, /NOT_FOUND/],
      [ROP, 0, ADMIN, /NOT_FOUND/],
      ['00000000-0000-4000-8000-0000000000ff', 0, ADMIN, /NOT_FOUND/],
    ] as const)
      await asOwner(db, async (tx) => {
        await expect(off(tx, who, days, uid)).rejects.toThrow(code);
      });
  });
});

describe('who may choose and see', () => {
  it('the ROP of the room and the admin; not an operator, another room’s ROP or a person who left', async () => {
    await asOwner(db, async (tx) => {
      expect(await choose(tx, 'quota', 5, 3_000_000, ADMIN)).toBe(0);
      expect(await panel(tx, ADMIN)).toMatchObject({ mode: 'quota', chosen: true, leads: 5, sum: 3_000_000 });
      expect((await panel(tx)).operators.map((o) => o.name)).toEqual(['Aziza', 'Bobur', 'Charos']);
    });
    for (const uid of [A, DEMO_USERS.rop, LEFT]) {
      await asOwner(db, async (tx) => {
        await expect(choose(tx, 'auto', 4, 1, uid)).rejects.toThrow(/FORBIDDEN|UNAUTHORIZED|AUTH/);
      });
      await asOwner(db, async (tx) => {
        await expect(panel(tx, uid)).rejects.toThrow(/FORBIDDEN|UNAUTHORIZED|AUTH/);
      });
    }
  });

  it('a ROP without a room manages no room at all', async () => {
    for (const sql of [
      `select public.set_lead_distribution('${ROOM}', 'auto', 4, 1)`,
      `select public.lead_distribution('${ROOM}')`,
      `select public.set_room_workdays('${ROOM}', '{1}')`,
    ])
      await asOwner(db, async (tx) => {
        await tx.q('update public.users set room_id = null where id = $1', [ROP]);
        await expect(as(tx, ROP, () => tx.q(sql))).rejects.toThrow(/FORBIDDEN/);
      });
  });

  it('refuses a wrong way or number', async () => {
    for (const [mode, leads, sum, code] of [
      ['best', 4, 1_000_000, /BAD_MODE/],
      ['quota', 0, 1_000_000, /BAD_LEADS/],
      ['quota', 101, 1_000_000, /BAD_LEADS/],
      ['quota', 4, 0, /BAD_SUM/],
    ] as const)
      await asOwner(db, async (tx) => {
        await expect(choose(tx, mode, leads, sum)).rejects.toThrow(code);
      });
  });

  it('the inner functions and the start times are closed to every user', async () => {
    for (const sql of [
      `select app_private.hand_out('${ROOM}')`,
      `select * from app_private.lead_turns('${ROOM}')`,
      'select * from app_private.lead_portions',
      `update public.rooms set lead_mode = 'auto'`,
    ])
      await asUser(db, ADMIN, async (tx) => {
        await expect(tx.q(sql)).rejects.toThrow(/permission denied/);
      });
  });
});
