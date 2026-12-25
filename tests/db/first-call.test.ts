// B4.2 (docs/loyiha.md 17): the first call within 15 working minutes, 09:00-21:00 on the working days of the room.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_SOURCES, DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db.close();
});

describe('first_call_deadline', () => {
  // 25 December 2026 is a Friday; the room rests on Sunday.
  it.each([
    ['in the day', '2026-12-25 14:00', '2026-12-25 14:15'],
    ['at night: the morning', '2026-12-25 02:00', '2026-12-25 09:15'],
    ['in the evening: the next morning', '2026-12-25 22:30', '2026-12-26 09:15'],
    ['just before closing: the rest goes on in the morning', '2026-12-25 20:50', '2026-12-26 09:05'],
    ['the last full quarter', '2026-12-25 20:45', '2026-12-25 21:00'],
    ['Saturday evening: Sunday is skipped', '2026-12-26 21:00', '2026-12-28 09:15'],
    ['Sunday noon', '2026-12-27 12:00', '2026-12-28 09:15'],
  ])('%s', (_, from, want) =>
    asOwner(db, async (tx) => {
      const [r] = await tx.q<{ d: string }>(
        `select to_char(public.first_call_deadline(($1 || '+05')::timestamptz, '{1,2,3,4,5,6}') at time zone 'Asia/Tashkent', 'YYYY-MM-DD HH24:MI') as d`,
        [from],
      );
      expect(r!.d).toBe(want);
    }),
  );
});

describe('first_call_report', () => {
  interface Report {
    ok: number;
    late: number;
    waiting: number;
    rows: { key: string | null; name: string; ok: number; late: number; waiting: number }[];
  }
  const DAY = '2025-03-10'; // a Monday
  async function scene(tx: Tx) {
    let n = 0;
    const add = async (
      at: string,
      call: string | null,
      o: { owner?: string | null; stage?: string; source?: string; pipeline?: string } = {},
    ) => {
      const [c] = await tx.q<{ id: string }>(
        `insert into public.customers (full_name, phone_e164) values ('Test', $1) returning id`,
        [`+99899000990${n++}`],
      );
      await tx.q(
        `insert into public.leads (customer_id, source_id, room_id, owner_id, stage, pipeline, created_at, first_call_at)
         select $1, $2, room_id, $3, $4::public.lead_stage, $5, $6::timestamptz, $7::timestamptz
         from public.leads where room_id is not null limit 1`,
        [
          c!.id,
          o.source ?? DEMO_SOURCES.website,
          o.owner === undefined ? DEMO_USERS.operator : o.owner,
          o.stage ?? 'refused',
          o.pipeline ?? 'lidlar',
          `${DAY} ${at}+05`,
          call && `${DAY} ${call}+05`,
        ],
      );
    };
    await add('10:00', '10:15');
    await add('03:00', '09:10');
    await add('10:00', '10:16');
    await add('10:00', '10:05', { owner: DEMO_USERS.operator2 });
    await add('10:00', null, { owner: null, stage: 'new' }); // never called: late by now
    // Not counted: closed without a call, "Baza", Excel.
    await add('10:00', null);
    await add('10:00', '12:00', { pipeline: 'baza' });
    await add('10:00', '12:00', { source: '00000000-0000-4000-8000-000000000505' });
  }
  const report = async (tx: Tx, uid: string) => {
    await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
    await tx.exec('set local role authenticated');
    return (await tx.q<{ r: Report }>('select public.first_call_report($1, $1) as r', [DAY]))[0]!.r;
  };

  it('counts in time and late, by operator, for the whole room', () =>
    asOwner(db, async (tx) => {
      await scene(tx);
      const r = await report(tx, DEMO_USERS.rop);
      expect(r).toMatchObject({ ok: 3, late: 2, waiting: 0 });
      expect(r.rows.find((x) => x.key === DEMO_USERS.operator)).toMatchObject({ ok: 2, late: 1 });
      expect(r.rows.find((x) => x.key === null)).toMatchObject({ name: 'Biriktirilmagan', late: 1 });
    }));

  it('an operator sees only own leads', () =>
    asOwner(db, async (tx) => {
      await scene(tx);
      const r = await report(tx, DEMO_USERS.operator2);
      expect(r).toMatchObject({ ok: 1, late: 0 });
      expect(r.rows.map((x) => x.key)).toEqual([DEMO_USERS.operator2]);
    }));

  it('a talk begun in time is not late when its result is written later', () =>
    asOwner(db, async (tx) => {
      await scene(tx);
      const call = (status: string, direction: string) =>
        tx.q(
          `insert into public.calls (call_id, lead_id, direction, status, started_at)
           select 'test-' || $1 || $2, id, $2, $1, $3::timestamptz + interval '5 minutes' from public.leads where first_call_at = $4::timestamptz`,
          [status, direction, `${DAY} 10:00+05`, `${DAY} 10:16+05`],
        );
      const late = async () =>
        (await tx.q<{ n: number }>(`select (public.first_call_report($1, $1) ->> 'late')::int as n`, [DAY]))[0]!.n;
      await call('no_answer', 'in'); // the client rang, nobody picked up
      expect(await late()).toBe(2);
      await call('answered', 'out');
      expect(await late()).toBe(1);
    }));

  it('a lead that came just now is still waiting', () =>
    asOwner(db, async (tx) => {
      const [l] = await tx.q<{ id: string }>(
        `update public.leads set created_at = now()
          where id = (select id from public.leads where stage = 'new' and first_call_at is null limit 1) returning id`,
      );
      const [v] = await tx.q<{ state: string }>('select state from public.v_first_call where lead_id = $1', [l!.id]);
      expect(v!.state).toBe('waiting');
    }));
});
