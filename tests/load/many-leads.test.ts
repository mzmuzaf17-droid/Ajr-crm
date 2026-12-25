import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listCustomers } from '@/features/customers/queries';
import {
  kanbanLeads,
  leadCard,
  listLeads,
  neighbours,
  queueCounts,
  quickSearch,
  reasonCounts,
} from '@/features/leads/queries';
import { loadNews } from '@/features/notifications/queries';
import { callQueue, taskBoard } from '@/features/tasks/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS } from '@/lib/db/seed-demo';
import type { Role } from '@/lib/labels';
import { asOwner, freshDb } from '../db/helpers';

/**
 * 18.1: with many leads a screen must not ask "may this person see it?" again for every row. The number of checks is
 * counted by Postgres itself, so the result does not depend on how fast the computer is.
 */
const MINE = 3000;
const OTHERS = 5000;
/** Checks per screen: a handful per query. Before 18.1 it was several for every lead. */
const MAX_CHECKS = 400;
/**
 * Screens take 10–150 ms here. This generous limit catches one that became many times slower for another reason: a lost
 * index, or a plan that compares every task with every lead (the admin's call queue did that while 18.1 was written).
 */
const MAX_MS = 1000;

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
  await db.tx(async (tx) => {
    await tx.exec(`
      insert into public.rooms (id, name) values ('00000000-0000-4000-8000-0000000000c2', '2-xona');
      insert into public.users (id, login, full_name, role, room_id)
        select ('00000000-0000-4000-8000-0000000001' || lpad(g::text, 2, '0'))::uuid, 'many' || g, 'Operator ' || g, 'operator',
               '00000000-0000-4000-8000-0000000000c2' from generate_series(10, 29) g;
      insert into public.customers (full_name, phone_e164, region)
        select 'Yuklama ' || g, '+99833' || lpad(g::text, 7, '0'), 'Buxoro' from generate_series(1, ${MINE + OTHERS}) g;
    `);
    await tx.q(
      `insert into public.leads (customer_id, product_id, source_id, owner_id, room_id, stage, lost_reason, created_at, stage_changed_at, first_call_at, confirmed_at, closed_at)
       select c.id, (select id from public.products order by sort limit 1), (select id from public.sources order by created_at limit 1),
         case when c.n <= ${MINE} then $1::uuid else ('00000000-0000-4000-8000-0000000001' || (10 + c.n % 20))::uuid end,
         case when c.n <= ${MINE} then $2::uuid else '00000000-0000-4000-8000-0000000000c2' end,
         c.stage, case when c.stage = 'refused' then 'expensive'::public.lost_reason end, c.at, c.at + interval '1 hour',
         case when c.stage <> 'new' then c.at + interval '5 minutes' end,
         case when c.stage = 'confirmed' then c.at + interval '1 hour' end,
         case when c.stage in ('confirmed', 'refused') then c.at + interval '1 hour' end
       from (select id, n, now() - (1 + n % 60) * interval '1 day' as at,
               (array['new', 'no_answer', 'callback', 'almost', 'confirmed', 'confirmed', 'refused', 'refused', 'refused', 'refused']::public.lead_stage[])[1 + n % 10] as stage
               from (select id, substr(phone_e164, 7)::int as n from public.customers where full_name like 'Yuklama %') k) c`,
      [DEMO_USERS.operator, DEMO_ROOM],
    );
    await tx.exec(`
      insert into public.tasks (lead_id, kind, due_at, assignee_id)
        select l.id, 'callback', now() + (random() * 6 - 2) * interval '1 day', l.owner_id
          from public.leads l join public.customers c on c.id = l.customer_id
         where c.full_name like 'Yuklama %' and l.stage in ('new', 'no_answer', 'callback', 'almost');
      insert into public.lead_events (lead_id, actor_id, kind, note)
        select l.id, l.owner_id, 'note', 'Izoh ' || g
          from public.leads l join public.customers c on c.id = l.customer_id, generate_series(1, 3) g
         where c.full_name like 'Yuklama %';
      insert into public.orders (lead_id, total, created_by, confirmed_at, approval)
        select l.id, 400000, l.owner_id, l.confirmed_at, 'ok'
          from public.leads l join public.customers c on c.id = l.customer_id
         where c.full_name like 'Yuklama %' and l.stage = 'confirmed';
      insert into public.order_items (order_id, product_id, qty)
        select o.id, l.product_id, 1 from public.orders o join public.leads l on l.id = o.lead_id
        on conflict do nothing;
      analyze;
    `);
  });
});
afterAll(async () => {
  await db?.close();
});

/** Permission checks made so far; the statistics may still hold those of an earlier transaction, so take the difference. */
const checksSoFar = async (tx: Tx) =>
  (
    await tx.q<{ n: number }>(
      `select coalesce(sum(calls), 0)::int as n from pg_stat_xact_user_functions
        where funcname in ('can_see_lead', 'current_app_role', 'current_room_id', 'open_lead_id')`,
    )
  )[0]!.n;

/** Runs one screen as the person and tells how many permission checks and how much time it took. */
async function measure(uid: string, screen: (tx: Tx) => Promise<unknown>) {
  return asOwner(db, async (tx) => {
    const before = await checksSoFar(tx);
    await tx.q(
      `select set_config('track_functions', 'all', true), set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`,
      [JSON.stringify({ sub: uid })],
    );
    const start = performance.now();
    await screen(tx);
    const ms = performance.now() - start;
    await tx.q('reset role');
    return { checks: (await checksSoFar(tx)) - before, ms };
  });
}

const board = { pipeline: 'lidlar' } as const;
const report = (name: string) => (tx: Tx) => tx.q(`select public.${name}(current_date - 30, current_date, null, null)`);
const SCREENS: [string, (tx: Tx, me: { id: string; role: Role }, lead: string) => Promise<unknown>][] = [
  ['doska', (tx) => kanbanLeads(tx, board)],
  ['doska: navbatlar', (tx) => queueCounts(tx, board)],
  ['doska: sabablar', (tx) => reasonCounts(tx, board)],
  ['ro‘yxat', (tx) => listLeads(tx, board, 1)],
  ['qidiruv', (tx) => quickSearch(tx, 'Yuklama 12')],
  ['eski xaridorlar', (tx) => listCustomers(tx, { q: '', onlyBuyers: true, months: 0, page: 1 })],
  ['vazifalar', (tx) => taskBoard(tx, false)],
  ['xabarlar', (tx, me) => loadNews(tx, me, [])],
  ['karta', (tx, _, lead) => leadCard(tx, lead)],
  ['karta: ro‘yxatdagi o‘rni', (tx, _, lead) => neighbours(tx, board, lead)],
  ['karta: qo‘ng‘iroqlar navbati', (tx, _, lead) => callQueue(tx, lead, null)],
  ['bosh ekran', (tx) => tx.q('select public.home_summary()')],
  ['analitika', report('analytics')],
  ['analitika: vykup', report('buyout_report')],
  ['analitika: qayta xarid', report('repeat_report')],
  ['analitika: birinchi qo‘ng‘iroq', report('first_call_report')],
];

describe('screens with 8 000 leads', () => {
  it.each(['operator', 'rop', 'admin'] as const)(
    '%s: permission is checked a few times, not for every lead',
    async (role) => {
      const me = { id: DEMO_USERS[role], role };
      const [lead] = await db.tx((tx) =>
        tx.q<{ id: string }>(
          `select id from public.leads where owner_id = $1 and stage = 'callback' order by created_at desc, id limit 1`,
          [DEMO_USERS.operator],
        ),
      );
      const slow: string[] = [];
      for (const [name, screen] of SCREENS) {
        const run = () => measure(me.id, (tx) => screen(tx, me, lead!.id));
        const { checks, ms: first } = await run();
        // A busy computer may stop for a moment: a slow screen gets a second chance.
        const ms = first > MAX_MS ? (await run()).ms : first;
        if (process.env.LOAD_REPORT) process.stderr.write(`${role}\t${name}\t${checks}\t${Math.round(ms)} ms\n`);
        if (checks > MAX_CHECKS) slow.push(`${name}: ${checks} checks`);
        if (ms > MAX_MS) slow.push(`${name}: ${Math.round(ms)} ms`);
      }
      expect(slow).toEqual([]);
    },
  );
});

describe('a number that was Spam (18.5)', () => {
  it('reads the cards of this client, not every Spam card: each waiting lead is looked at on every new lead and order', async () => {
    await asOwner(db, async (tx) => {
      await tx.exec(`
        update public.leads set stage = 'invalid', lost_reason = 'wrong_number' where stage = 'refused';
        analyze public.leads;
      `);
      const [lead] = await tx.q<{ id: string; owner: string }>(
        `with s as (select customer_id, source_id, room_id, owner_id from public.leads where stage = 'invalid' and owner_id = $1 limit 1),
           n as (insert into public.leads (customer_id, source_id, room_id, is_repeat)
             select customer_id, source_id, room_id, true from s returning id)
         select n.id, s.owner_id as owner from n, s`,
        [DEMO_USERS.operator],
      );
      const read = async () =>
        (
          await tx.q<{ n: number }>(
            `select (seq_tup_read + coalesce(idx_tup_fetch, 0))::int as n from pg_stat_xact_user_tables where relid = 'public.leads'::regclass`,
          )
        )[0]!.n;
      const before = await read();
      const [r] = await tx.q<{ had: string[] }>('select app_private.spam_operators($1) as had', [lead!.id]);
      expect(r!.had).toEqual([lead!.owner]);
      expect((await read()) - before).toBeLessThan(50);
    });
  });
});
