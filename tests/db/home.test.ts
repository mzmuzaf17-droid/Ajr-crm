import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { HomeSummary } from '@/features/dashboard/home';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(() => db.close());

type Order = { by: string; at: string; total: number; status?: 'confirmed' | 'canceled'; lead?: string };
const mln = (n: number) => n * 1_000_000;

/** Free leads of the operator to hang test orders on (one confirmed order per lead). */
async function freeLeads(tx: Tx, n: number) {
  const rows = await tx.q<{ id: string }>(
    `select l.id from public.leads l where l.owner_id = $1
       and not exists (select 1 from public.orders o where o.lead_id = l.id and o.status = 'confirmed') order by l.id limit $2`,
    [U.operator, n],
  );
  expect(rows).toHaveLength(n);
  return rows.map((r) => r.id);
}
async function setup(tx: Tx, orders: Order[]) {
  await tx.q('reset role');
  const leads = await freeLeads(tx, orders.length);
  for (const [i, o] of orders.entries())
    await tx.q(
      `insert into public.orders (lead_id, total, status, created_by, confirmed_at, approval)
       values ($1, $2, $3, $4, $5::timestamp at time zone 'Asia/Tashkent', 'ok')`,
      [leads[i], o.total, o.status ?? 'confirmed', o.by, o.at],
    );
  await tx.q('set local role authenticated');
  return leads;
}
const home = async (tx: Tx, local: string) =>
  (
    await tx.q<{ r: HomeSummary }>(`select public.home_summary($1::timestamp at time zone 'Asia/Tashkent') as r`, [
      local,
    ])
  )[0]!.r;

describe('home_summary (U34)', () => {
  const NOW = '2040-03-10 14:30';

  it('splits placed and confirmed orders, by the Tashkent month, and never counts a colleague’s orders', async () => {
    await asUser(db, U.operator, async (tx) => {
      await setup(tx, [
        { by: U.operator, at: '2040-02-29 23:59', total: mln(7) },
        { by: U.operator, at: '2040-03-01 00:00', total: mln(30) },
        { by: U.operator, at: '2040-03-05 12:00', total: mln(20) },
        { by: U.operator, at: '2040-03-06 12:00', total: mln(4), status: 'canceled' },
        { by: U.operator, at: '2040-03-10 14:31', total: mln(90) },
        { by: U.operator2, at: '2040-03-06 12:00', total: mln(100) },
      ]);
      const h = await home(tx, NOW);
      expect(h).toMatchObject({
        today: '2040-03-10',
        placed_sum: mln(54),
        placed_count: 3,
        confirmed_sum: mln(50),
        confirmed_count: 2,
      });
      // 10 % + 1 mln for the full 40 mln; 30 mln more to the next one (docs 4.5).
      expect(h.pay).toMatchObject({
        total: mln(6),
        commission: mln(5),
        bonus: mln(1),
        percent: 10,
        to_next_bonus: mln(30),
        bonus_step: mln(40),
        bonus_amount: mln(1),
      });
    });
  });

  it('keeps an order with its author after the lead went to a colleague', async () => {
    await asUser(db, U.operator, async (tx) => {
      const [lead] = await setup(tx, [{ by: U.operator, at: '2040-03-05 12:00', total: mln(20) }]);
      await tx.q('reset role');
      await tx.q('update public.leads set owner_id = $2 where id = $1', [lead, U.operator2]);
      await tx.q('set local role authenticated');
      expect(await home(tx, NOW)).toMatchObject({ placed_sum: mln(20), confirmed_sum: mln(20) });
    });
  });

  it('draws the day by hours and compares it with yesterday by the same time', async () => {
    await asUser(db, U.operator, async (tx) => {
      await setup(tx, [
        { by: U.operator, at: '2040-03-09 14:30', total: mln(1) },
        { by: U.operator, at: '2040-03-09 14:31', total: mln(50) },
        { by: U.operator, at: '2040-03-10 11:15', total: mln(2) },
        { by: U.operator, at: '2040-03-10 14:10', total: mln(3) },
      ]);
      const { day } = await home(tx, NOW);
      expect(day.total).toBe(mln(5));
      expect(day.before).toBe(mln(1));
      expect(day.points.map((p) => [p.minute / 60, p.sum / 1e6])).toEqual([
        [9, 0],
        [10, 0],
        [11, 0],
        [12, 2],
        [13, 2],
        [14, 2],
        [14.5, 5],
      ]);
      // On the hour itself the last point still holds everything sold so far.
      const sharp = await tx.q<{ r: HomeSummary }>(
        `select public.home_summary('2040-03-10 14:10:40'::timestamp at time zone 'Asia/Tashkent') as r`,
      );
      expect(sharp[0]!.r.day.points.at(-1)).toEqual({ minute: 850, sum: mln(5) });
      await tx.q('reset role');
      await tx.q(`update public.orders set confirmed_at = '2040-03-10 14:00:20'::timestamp at time zone 'Asia/Tashkent' where total = $1 and confirmed_at > '2040-03-10'`, [mln(3)]);
      await tx.q('set local role authenticated');
      const [first] = await tx.q<{ r: HomeSummary }>(
        `select public.home_summary('2040-03-10 14:00:40'::timestamp at time zone 'Asia/Tashkent') as r`,
      );
      expect(first!.r.day.points.at(-1)).toEqual({ minute: 840, sum: mln(5) });
      // Right after midnight there is still one point.
      expect((await home(tx, '2040-03-11 00:00')).day.points).toEqual([{ minute: 0, sum: 0 }]);
    });
  });

  it('grows the month day by day and compares it with the same moment of last month', async () => {
    await asUser(db, U.operator, async (tx) => {
      await setup(tx, [
        { by: U.operator, at: '2040-02-03 10:00', total: mln(10) },
        { by: U.operator, at: '2040-02-20 10:00', total: mln(40) },
        { by: U.operator, at: '2040-03-02 10:00', total: mln(5) },
        { by: U.operator, at: '2040-03-04 10:00', total: mln(7), status: 'canceled' },
      ]);
      const { month, year } = await home(tx, '2040-03-05 09:00');
      expect(month.total).toBe(mln(12));
      expect(month.before).toBe(mln(10));
      expect(month.points.map((p) => [p.day, p.sum / 1e6])).toEqual([
        [1, 0],
        [2, 5],
        [3, 5],
        [4, 12],
        [5, 12],
      ]);
      expect(year.total).toBe(mln(62));
      expect(year.points.map((p) => p.sum / 1e6)).toEqual([0, 50, 12]);
      expect(year.first).toEqual({ month: 2, sum: mln(50) });
      expect(year.last).toEqual({ month: 2, sum: mln(50) });
      // The 31st has no pair in February: the whole of it, and nothing of March.
      expect((await home(tx, '2040-03-31 23:00')).month.before).toBe(mln(50));
      // January compares with December of the year before.
      expect((await home(tx, '2040-01-10 12:00')).year).toMatchObject({ total: 0, first: null, last: null });
    });
  });

  it('U40: the days of the month one by one, how their orders went, and the whole of last month beside them', async () => {
    await asUser(db, U.operator, async (tx) => {
      const leads = await setup(tx, [
        { by: U.operator, at: '2040-02-03 10:00', total: mln(10) },
        { by: U.operator, at: '2040-02-29 23:59', total: mln(40) },
        { by: U.operator, at: '2040-03-02 10:00', total: mln(5) },
        { by: U.operator, at: '2040-03-02 23:59', total: mln(1) },
        { by: U.operator, at: '2040-03-04 10:00', total: mln(7), status: 'canceled' },
        { by: U.operator, at: '2040-03-04 11:00', total: mln(2) },
        { by: U.operator, at: '2040-03-05 08:00', total: mln(3) },
        { by: U.operator2, at: '2040-03-04 12:00', total: mln(100) },
      ]);
      await tx.q('reset role');
      const sent = (lead: string, state: string) =>
        tx.q(
          `update public.orders set delivery_state = $2, handed_at = confirmed_at, courier_id = (select id from public.couriers limit 1),
             delivery_date = confirmed_at::date,
             delivered_at = case when $2 = 'delivered' then confirmed_at end,
             returned_at = case when $2 = 'returned' then confirmed_at end,
             return_reason = case when $2 = 'returned' then 'refused' end
           where lead_id = $1`,
          [lead, state],
        );
      await sent(leads[2]!, 'delivered');
      await sent(leads[5]!, 'returned');
      await tx.q(`update public.orders set approval = 'waiting' where lead_id = $1`, [leads[6]]);
      await tx.q('set local role authenticated');
      const h = await home(tx, '2040-03-05 09:00');
      expect(h.month.days.map((d) => [d.day, d.sum / 1e6, d.count, d.won, d.way, d.lost, d.ok_count, d.ok_sum / 1e6])).toEqual([
        [1, 0, 0, 0, 0, 0, 0, 0],
        [2, 6, 2, 1, 1, 0, 2, 6],
        [3, 0, 0, 0, 0, 0, 0, 0],
        [4, 9, 2, 0, 0, 2, 1, 2],
        [5, 3, 1, 0, 1, 0, 0, 0],
      ]);
      expect(h.month.days.reduce((s, d) => s + d.sum, 0)).toBe(h.month.total);
      expect(h.month.days.reduce((s, d) => s + d.ok_sum, 0)).toBe(h.confirmed_sum);
      expect(h.month.prev).toHaveLength(29);
      expect(h.month.prev.filter((d) => d.sum)).toEqual([
        { day: 3, sum: mln(10) },
        { day: 29, sum: mln(40) },
      ]);
      // The same day and time of last month: only the order of 3 February.
      expect(h).toMatchObject({ placed_count: 5, placed_today: 1, placed_before: 1 });
    });
  });

  it('U40: the hours of today beside the whole of yesterday', async () => {
    await asUser(db, U.operator, async (tx) => {
      await setup(tx, [
        { by: U.operator, at: '2040-03-09 08:10', total: mln(1) },
        { by: U.operator, at: '2040-03-09 22:59', total: mln(4) },
        { by: U.operator, at: '2040-03-10 11:15', total: mln(2) },
        { by: U.operator, at: '2040-03-10 11:50', total: mln(2) },
        { by: U.operator, at: '2040-03-10 14:10', total: mln(3) },
      ]);
      const { day } = await home(tx, NOW);
      // From the first order of the two days (or 9:00) to now; yesterday to its last order (or 21:00).
      expect(day.hours.map((h) => [h.hour, h.sum / 1e6, h.count])).toEqual([
        [8, 0, 0],
        [9, 0, 0],
        [10, 0, 0],
        [11, 4, 2],
        [12, 0, 0],
        [13, 0, 0],
        [14, 3, 1],
      ]);
      expect(day.hours.reduce((s, h) => s + h.sum, 0)).toBe(day.total);
      expect(day.prev.map((h) => h.hour)).toEqual(Array.from({ length: 15 }, (_, i) => i + 8));
      expect(day.prev.filter((h) => h.sum)).toEqual([
        { hour: 8, sum: mln(1) },
        { hour: 22, sum: mln(4) },
      ]);
      // A quiet day still has the hours of work; right after midnight there is one hour so far.
      const quiet = (await home(tx, '2040-03-20 12:00')).day;
      expect(quiet.hours.map((h) => h.hour)).toEqual([9, 10, 11, 12]);
      expect(quiet.prev.map((h) => h.hour)).toEqual(Array.from({ length: 13 }, (_, i) => i + 9));
      expect((await home(tx, '2040-03-20 00:00')).day.hours).toEqual([{ hour: 0, sum: 0, count: 0 }]);
    });
  });

  it('U40: leads by the day they came, the clients who came close to an order, and last month by the same day', async () => {
    await asUser(db, U.operator, async (tx) => {
      await tx.q('reset role');
      const l = await freeLeads(tx, 5);
      const [other] = await tx.q<{ id: string }>('select id from public.leads where owner_id = $1 limit 1', [U.operator2]);
      const at = (id: string, t: string, pipeline = 'lidlar') =>
        tx.q(
          `update public.leads set pipeline = $3, created_at = $2::timestamp at time zone 'Asia/Tashkent' where id = $1`,
          [id, t, pipeline],
        );
      await at(l[0]!, '2040-02-10 14:30');
      await at(l[1]!, '2040-02-10 14:31');
      await at(l[2]!, '2040-03-02 00:00');
      await at(l[3]!, '2040-03-10 09:00');
      await at(l[4]!, '2040-03-10 09:00', 'baza');
      await at(other!.id, '2040-03-10 08:00');
      const close = (id: string, t: string, from = 'consulting') =>
        tx.q(
          `insert into public.lead_events (lead_id, actor_id, kind, from_stage, to_stage, created_at)
           values ($1, $2, 'stage', $3, 'almost', $4::timestamp at time zone 'Asia/Tashkent')`,
          [id, U.operator, from, t],
        );
      await close(l[0]!, '2040-02-29 23:59');
      await close(l[0]!, '2040-03-01 00:00');
      // Twice in one day is one client; a new call time in the same stage is not a move.
      await close(l[2]!, '2040-03-04 10:00');
      await close(l[2]!, '2040-03-04 15:00');
      await close(l[3]!, '2040-03-05 10:00', 'almost');
      await close(l[4]!, '2040-03-04 10:00');
      await close(other!.id, '2040-03-04 10:00');
      await tx.q('set local role authenticated');
      const h = await home(tx, NOW);
      const by = (k: 'leads' | 'near') => h.month.days.filter((d) => d[k]).map((d) => [d.day, d[k]]);
      expect(h).toMatchObject({ leads: 2, leads_today: 1, leads_before: 1 });
      expect(by('leads')).toEqual([
        [2, 1],
        [10, 1],
      ]);
      expect(by('near')).toEqual([
        [1, 1],
        [4, 1],
      ]);
      // The ROP sees the room, the admin everything.
      for (const who of [U.rop, U.admin]) {
        await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who })]);
        const m = (await home(tx, NOW)).month.days;
        expect(m[3]!.near, who).toBe(2);
        expect(m[9]!.leads, who).toBe(2);
      }
      // A lead that went to another room is counted there, not by this ROP.
      await tx.q('reset role');
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('Test xona') returning id`);
      await tx.q('update public.leads set room_id = $1 where id = $2', [room!.id, other!.id]);
      await tx.q('set local role authenticated');
      for (const [who, n] of [
        [U.rop, 1],
        [U.admin, 2],
      ] as const) {
        await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who })]);
        const m = (await home(tx, NOW)).month.days;
        expect([m[3]!.near, m[9]!.leads], who).toEqual([n, n]);
      }
    });
  });

  it('counts the leads received this month and the expected orders, only own ones', async () => {
    await asUser(db, U.operator, async (tx) => {
      const ids = await setup(tx, []);
      expect(ids).toEqual([]);
      await tx.q('reset role');
      const l = await freeLeads(tx, 5);
      const [other] = await tx.q<{ id: string }>('select id from public.leads where owner_id = $1 limit 1', [U.operator2]);
      await tx.q(`update public.leads set stage = 'consulting' where stage = 'almost'`);
      const at = (id: string, t: string) =>
        tx.q(`update public.leads set pipeline = 'lidlar', created_at = $2::timestamp at time zone 'Asia/Tashkent' where id = $1`, [id, t]);
      await at(l[0]!, '2040-02-29 23:59');
      await at(l[1]!, '2040-03-01 00:00');
      await at(l[2]!, '2040-03-10 08:00');
      await at(other!.id, '2040-03-10 08:00');
      await at(l[3]!, '2040-03-10 09:00');
      await tx.q(`update public.leads set pipeline = 'baza' where id = $1`, [l[3]]);
      await tx.q(`update public.leads set stage = 'almost' where id = any($1::uuid[])`, [[l[0], l[1], l[2], l[3], other!.id]]);
      await tx.q(`delete from public.tasks where lead_id = any($1::uuid[])`, [l]);
      for (const [id, due] of [
        [l[0], '2040-03-10 23:59'],
        [l[1], '2040-03-11 00:00'],
      ])
        await tx.q(
          `insert into public.tasks (lead_id, kind, due_at, assignee_id) values ($1, 'callback', $2::timestamp at time zone 'Asia/Tashkent', $3)`,
          [id, due, U.operator],
        );
      await tx.q('set local role authenticated');
      expect(await home(tx, NOW)).toMatchObject({ leads: 2, leads_today: 1, expected: 3, expected_today: 1 });
    });
  });

  it('ROP: the own room without pay; admin: everything; nobody signed in: refused', async () => {
    const spec: Order[] = [
      { by: U.operator, at: '2040-03-05 12:00', total: mln(20) },
      { by: U.operator2, at: '2040-03-05 12:00', total: mln(10) },
    ];
    const elsewhere = async (tx: Tx, lead: string) => {
      await tx.q('reset role');
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('Test xona') returning id`);
      await tx.q('update public.leads set room_id = $1 where id = $2', [room!.id, lead]);
      await tx.q('set local role authenticated');
    };
    await asUser(db, U.rop, async (tx) => {
      const [, moved] = await setup(tx, spec);
      expect(await home(tx, NOW)).toMatchObject({ placed_sum: mln(30), pay: null });
      await elsewhere(tx, moved!);
      expect(await home(tx, NOW)).toMatchObject({ placed_sum: mln(20) });
    });
    await asUser(db, U.admin, async (tx) => {
      const [, moved] = await setup(tx, spec);
      await elsewhere(tx, moved!);
      expect(await home(tx, NOW)).toMatchObject({ placed_sum: mln(30), pay: null });
    });
    await expect(asUser(db, '00000000-0000-4000-8000-00000000dead', (tx) => home(tx, NOW))).rejects.toThrow();
    await expect(
      db.tx(async (tx) => {
        await tx.q('set local role anon');
        await tx.q('select public.home_summary()');
      }),
    ).rejects.toThrow(/permission denied/);
  });

  it('today’s numbers agree with the plan, the pay and the rating', async () => {
    await asUser(db, U.operator, async (tx) => {
      const [r] = await tx.q<{ h: HomeSummary; sold: number; pay: number; rated: number }>(
        `select public.home_summary() as h, (public.plan_status()->>'sold')::bigint as sold,
           (public.dashboard()->'pay'->>'total')::bigint as pay,
           (select total from public.rating('month') where is_me) as rated`,
      );
      expect(r!.h.confirmed_sum).toBeGreaterThan(0);
      expect(r!.h.confirmed_sum).toBe(r!.sold);
      expect(r!.h.confirmed_sum).toBe(r!.rated);
      expect(r!.h.pay!.total).toBe(r!.pay);
      expect(r!.h.month.points.at(-1)!.sum).toBe(r!.h.placed_sum);
      expect(r!.h.day.points.at(-1)!.sum).toBe(r!.h.day.total);
    });
  });
});

describe('rooms_rating (U34)', () => {
  type Row = { place: number; room: string; rop: string | null; operators: number; orders: number; total: number; progress: number | null; is_mine: boolean };
  const rooms = (tx: Tx, period: string) =>
    tx.q<Row>('select * from public.rooms_rating($1, $2::date)', [period, '2040-03-10']);
  async function twoRooms(tx: Tx) {
    await setup(tx, [
      { by: U.operator, at: '2040-03-05 12:00', total: mln(20) },
      { by: U.operator2, at: '2040-03-05 12:00', total: mln(5) },
      { by: U.operator2, at: '2040-03-10 12:00', total: mln(5) },
      { by: U.operator2, at: '2040-03-10 13:00', total: mln(50), status: 'canceled' },
    ]);
    await tx.q('reset role');
    const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('Test xona') returning id`);
    await tx.q(`insert into public.rooms (name) values ('Bo‘sh xona')`);
    await tx.q('update public.users set room_id = $1 where id = $2', [room!.id, U.operator2]);
    await tx.q(`insert into public.plans (user_id, month, amount) values ($1, '2040-03-01', $2)`, [U.operator, mln(40)]);
    await tx.q('set local role authenticated');
  }

  it('ranks rooms by confirmed orders, then by sum; every role sees the same totals and no plan amount', async () => {
    for (const [who, mine] of [
      [U.operator, true],
      [U.rop, true],
      [U.admin, false],
    ] as const)
      await asUser(db, who, async (tx) => {
        await twoRooms(tx);
        const month = await rooms(tx, 'month');
        expect(month.map((r) => [r.place, r.room, r.operators, r.orders, r.total, r.progress])).toEqual([
          [1, 'Test xona', 1, 2, mln(10), null],
          [2, '1-xona', 1, 1, mln(20), 50],
        ]);
        expect(month[1]).toMatchObject({ is_mine: mine, room_id: DEMO_ROOM });
        expect(month[1]!.rop).toBeTruthy();
        expect(Object.keys(month[0]!).sort()).toEqual(
          ['is_mine', 'operators', 'orders', 'place', 'progress', 'room', 'room_id', 'rop', 'total'].sort(),
        );
        expect((await rooms(tx, 'day')).map((r) => [r.room, r.orders, r.progress])).toEqual([
          ['Test xona', 1, null],
          ['1-xona', 0, null],
        ]);
      });
  });

  it('refuses a bad period and people who are not signed in', async () => {
    await asUser(db, U.operator, async (tx) => {
      await expect(rooms(tx, 'year')).rejects.toThrow(/BAD_PERIOD/);
    });
    await expect(
      db.tx(async (tx) => {
        await tx.q('set local role anon');
        await tx.q('select * from public.rooms_rating()');
      }),
    ).rejects.toThrow(/permission denied/);
  });
});
