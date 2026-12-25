import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

/** 18.1: the policies became faster; who sees which row must stay exactly the same. */
const ROOM2 = '00000000-0000-4000-8000-0000000000b2';
const ROP2 = '00000000-0000-4000-8000-0000000000b3';
const OP3 = '00000000-0000-4000-8000-0000000000b4';
const GONE = '00000000-0000-4000-8000-0000000000b5';
const GONE_ROP = '00000000-0000-4000-8000-0000000000b6';
const ROP_NO_ROOM = '00000000-0000-4000-8000-0000000000b7';
const OP_NO_ROOM = '00000000-0000-4000-8000-0000000000b8';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.q(`insert into public.rooms (id, name) values ($1, '2-xona')`, [ROOM2]);
    await tx.q(
      `insert into public.users (id, login, full_name, role, room_id, is_active) values
         ($1, 'rop2', 'Ikkinchi ROP', 'rop', $4, true), ($2, 'op3', 'Uchinchi Operator', 'operator', $4, true),
         ($3, 'gone', 'Ishdan ketgan', 'operator', $5, false)`,
      [ROP2, OP3, GONE, ROOM2, DEMO_ROOM],
    );
    await tx.q(
      `insert into public.users (id, login, full_name, role, room_id, is_active) values
         ($1, 'gone-rop', 'Ishdan ketgan ROP', 'rop', $4, false),
         ($2, 'rop0', 'Xonasiz ROP', 'rop', null, true), ($3, 'op0', 'Xonasiz Operator', 'operator', null, true)`,
      [GONE_ROP, ROP_NO_ROOM, OP_NO_ROOM, DEMO_ROOM],
    );
    // Every fifth lead goes to the second room (some of them without an owner), some stay with the one who left.
    await tx.q(
      `with n as (select id, row_number() over (order by created_at, id) as n from public.leads)
       update public.leads l set
         room_id = case when n.n % 5 = 0 then $1::uuid else l.room_id end,
         owner_id = case when n.n % 10 = 0 then null when n.n % 5 = 0 then $2::uuid when n.n % 7 = 0 then $3::uuid else l.owner_id end
       from n where n.id = l.id`,
      [ROOM2, OP3, GONE],
    );
    // Leads without a room: "no room" must never count as "the same room".
    await tx.q(
      `with n as (select id, row_number() over (order by created_at, id) as n from public.leads)
       update public.leads l set room_id = null, owner_id = case when n.n % 2 = 0 then $1::uuid end
       from n where n.id = l.id and n.n % 11 = 0`,
      [OP_NO_ROOM],
    );
    await tx.q('update public.tasks t set assignee_id = l.owner_id from public.leads l where l.id = t.lead_id');
    // A task for a colleague on a lead that is not theirs, and one without a lead.
    await tx.q(
      `insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
       select id, 'other'::public.task_kind, 'Yordam', now(), $1::uuid, $2::uuid from (select id from public.leads where room_id = $3 limit 3) x
       union all select null, 'other'::public.task_kind, 'Shaxsiy', now(), $2::uuid, $2::uuid`,
      [DEMO_USERS.operator2, ROP2, ROOM2],
    );
    await tx.q(
      `insert into public.calls (call_id, lead_id, user_id, status)
       select 'a' || n, case when n % 6 = 0 then null else id end, case when n % 2 = 0 then $1::uuid else $2::uuid end, 'answered'
       from (select id, row_number() over (order by id) as n from public.leads) x`,
      [DEMO_USERS.operator, OP3],
    );
    await tx.q(
      `insert into public.customer_contacts (customer_id, name, phone_e164) select id, 'Yaqini', phone_e164 from public.customers`,
    );
    await tx.q(`insert into public.customer_profile (customer_id, problem) select id, 'Sinov' from public.customers
                on conflict do nothing`);
    await tx.q(
      `insert into public.plans (user_id, month, amount) values ($1, '2026-01-01', 1), ($2, '2026-01-01', 1), ($3, '2026-01-01', 1)`,
      [OP3, ROP2, GONE],
    );
    await tx.q(`insert into public.export_log (user_id, rows) values ($1, 1), ($2, 1), ($3, 1)`, [
      DEMO_USERS.admin,
      DEMO_USERS.rop,
      ROP2,
    ]);
  });
});
afterAll(async () => {
  await db?.close();
});

/** Table → [its key, the rule]. `my_leads` are the leads the person may see; `u` is the person, `u.open` the invited card. */
const LEAD = `x.lead_id in (select id from my_leads)`;
const CUSTOMER = `in (select l.customer_id from public.leads l where l.id in (select id from my_leads))`;
const ADMIN = `u.role = 'admin' and u.is_active`;
const RULES: Record<string, [key: string, rule: string]> = {
  leads: ['x.id', 'x.id in (select id from my_leads)'],
  customers: ['x.id', `x.id ${CUSTOMER}`],
  customer_contacts: ['x.id', `x.customer_id ${CUSTOMER}`],
  customer_profile: ['x.customer_id', `x.customer_id ${CUSTOMER}`],
  orders: ['x.id', LEAD],
  order_items: [
    `x.order_id || ' ' || x.product_id`,
    `x.order_id in (select o.id from public.orders o where o.lead_id in (select id from my_leads))`,
  ],
  lead_events: ['x.id', LEAD],
  tasks: [
    'x.id',
    `(${ADMIN}) or x.assignee_id = u.id or x.created_by = u.id or ((u.role = 'rop' or x.lead_id = u.open) and ${LEAD})`,
  ],
  calls: ['x.id', `(${ADMIN}) or x.user_id = u.id or ${LEAD}`],
  users: ['x.id', `(${ADMIN}) or x.id = u.id or (u.is_active and x.room_id = u.room_id)`],
  rooms: ['x.id', `(${ADMIN}) or (u.is_active and x.id = u.room_id)`],
  plans: [
    `x.user_id || ' ' || x.month`,
    `(${ADMIN}) or x.user_id = u.id or (u.role = 'rop' and u.is_active and exists (select 1 from public.users k where k.id = x.user_id and k.room_id = u.room_id))`,
  ],
  export_log: ['x.id', `(${ADMIN}) or x.user_id = u.id`],
  settings: ['x.key', 'u.is_active'],
  products: ['x.id', 'u.is_active'],
  sources: ['x.id', 'u.is_active'],
};

async function seenRows(tx: Tx, uid: string, open: string | null) {
  const wanted: Record<string, string[]> = {};
  for (const [table, [key, rule]] of Object.entries(RULES)) {
    const rows = await tx.q<{ k: string }>(
      `with u as (select id, role, room_id, is_active, $2::uuid as open from public.users where id = $1),
         my_leads as (select l.id from public.leads l, u where u.is_active and (
           u.role = 'admin' or (u.role = 'rop' and l.room_id = u.room_id)
           or (u.role = 'operator' and l.owner_id = u.id) or l.id = u.open))
       select (${key})::text as k from public.${table} x, u where ${rule} order by 1`,
      [uid, open],
    );
    wanted[table] = rows.map((r) => r.k);
  }
  await tx.q(`select set_config('request.jwt.claims', $1, true), set_config('app.open_lead', $2, true)`, [
    JSON.stringify({ sub: uid }),
    open ?? '',
  ]);
  await tx.q('set local role authenticated');
  const seen: Record<string, string[]> = {};
  for (const [table, [key]] of Object.entries(RULES)) {
    const rows = await tx.q<{ k: string }>(`select (${key})::text as k from public.${table} x order by 1`);
    seen[table] = rows.map((r) => r.k);
  }
  await tx.q('reset role');
  return { wanted, seen };
}

describe('who sees which rows', () => {
  it.each([
    ['operator', DEMO_USERS.operator],
    ['operator of another room', OP3],
    ['ROP', DEMO_USERS.rop],
    ['ROP of another room', ROP2],
    ['admin', DEMO_USERS.admin],
  ])('%s: exactly the rows of the rule, in every table', async (_, uid) => {
    await asOwner(db, async (tx) => {
      const { wanted, seen } = await seenRows(tx, uid, null);
      expect(seen).toEqual(wanted);
      for (const table of ['leads', 'customers', 'customer_profile', 'orders', 'order_items', 'lead_events', 'tasks'])
        expect(seen[table]!.length, table).toBeGreaterThan(0);
      if (uid !== DEMO_USERS.admin) {
        const [{ n }] = (await tx.q<{ n: number }>('select count(*)::int as n from public.leads')) as [{ n: number }];
        expect(seen.leads!.length).toBeLessThan(n);
      }
    });
  });

  it.each([
    ['ROP without a room', ROP_NO_ROOM],
    ['operator without a room', OP_NO_ROOM],
  ])('%s: exactly the rows of the rule; "no room" is not a room', async (_, uid) => {
    await asOwner(db, async (tx) => {
      const [{ n }] = (await tx.q<{ n: number }>(
        'select count(*)::int as n from public.leads where room_id is null and owner_id is null',
      )) as [{ n: number }];
      expect(n).toBeGreaterThan(0);
      const { wanted, seen } = await seenRows(tx, uid, null);
      expect(seen).toEqual(wanted);
      expect(seen.users).toEqual([uid]);
      expect(seen.leads!.length > 0).toBe(uid === OP_NO_ROOM);
    });
  });

  it.each([
    ['operator', GONE],
    ['ROP', GONE_ROP],
  ])('%s who left: only rows with their own name, no client, history, order or price', async (_, uid) => {
    await asOwner(db, async (tx) => {
      const { wanted, seen } = await seenRows(tx, uid, null);
      expect(seen).toEqual(wanted);
      for (const t of ['leads', 'customers', 'customer_contacts', 'customer_profile', 'orders', 'order_items'])
        expect(seen[t], t).toEqual([]);
      for (const t of ['lead_events', 'products', 'sources', 'settings', 'rooms']) expect(seen[t], t).toEqual([]);
    });
  });

  it('a colleague invited to one card sees that card as well, and nothing else of the other room', async () => {
    await asOwner(db, async (tx) => {
      const [card] = await tx.q<{ id: string }>(
        `select l.id from public.leads l join public.orders o on o.lead_id = l.id
          where l.room_id = $1 and l.owner_id = $2 order by l.id limit 1`,
        [DEMO_ROOM, DEMO_USERS.operator],
      );
      const [e] = await tx.q<{ id: number }>('select id from public.lead_events where lead_id = $1 limit 1', [
        card!.id,
      ]);
      for (const uid of [OP3, ROP2]) {
        // Not invited: naming the card opens nothing.
        await tx.exec('savepoint s');
        expect((await seenRows(tx, uid, card!.id)).seen.leads).not.toContain(card!.id);
        await tx.exec('rollback to savepoint s');
        await tx.q('insert into public.note_mentions (event_id, user_id, lead_id) values ($1, $2, $3)', [
          e!.id,
          uid,
          card!.id,
        ]);
        await tx.exec('savepoint s');
        const { wanted, seen } = await seenRows(tx, uid, card!.id);
        expect(seen.leads).toContain(card!.id);
        expect(seen).toEqual(wanted);
        await tx.exec('rollback to savepoint s');
      }
      // An invitation does not outlive the job.
      await tx.q('insert into public.note_mentions (event_id, user_id, lead_id) values ($1, $2, $3)', [
        e!.id,
        GONE_ROP,
        card!.id,
      ]);
      const { wanted, seen } = await seenRows(tx, GONE_ROP, card!.id);
      expect(seen).toEqual(wanted);
      expect(seen.leads).toEqual([]);
    });
  });
});

describe('policies are written so that Postgres checks the person once per query', () => {
  it('no policy calls the permission functions for every row', async () => {
    await asOwner(db, async (tx) => {
      const rows = await tx.q<{ name: string; rule: string }>(
        `select tablename || '.' || policyname as name, coalesce(qual, '') || ' ' || coalesce(with_check, '') as rule
           from pg_policies where schemaname in ('public', 'app_private')`,
      );
      expect(rows.length).toBeGreaterThan(30);
      // `( SELECT …)` without FROM is computed once for the query: cut it out, then look at what is left.
      const once = /\( SELECT (?:\((?:\w+\.)?\w+\(\) = '\w+'::app_role\)|(?:\w+\.)?\w+\(\))(?: AS "?[\w?]+"?)?\)/g;
      const perRow = rows.filter(({ rule }) =>
        /\b(can_see_lead|invited_to_lead|current_app_role|current_room_id|uid|open_lead_id|open_customer_id)\(/.test(
          rule.replace(once, ''),
        ),
      );
      expect(perRow.map((r) => r.name)).toEqual([]);
    });
  });
});
