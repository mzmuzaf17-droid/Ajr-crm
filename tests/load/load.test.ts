import { appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOMS, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { freshDb } from '../db/helpers';

/**
 * AC-95 load check: 5000 applications through ingest_application(), then a 100 000-lead database and p95 of the
 * heaviest screen queries. Runs in PGlite (single-threaded WASM Postgres), so real Postgres on the Airnet VPS
 * is expected to be faster; repeat with DATABASE_URL on the VPS before the pilot (docs/load-test.md).
 */
let db: Driver;
const results: Record<string, unknown> = {};
const T0 = performance.now();
const log = (m: string) => {
  mkdirSync('test-results', { recursive: true });
  appendFileSync('test-results/load-progress.log', `${((performance.now() - T0) / 1000).toFixed(1)}s ${m}\n`);
};

const asUserTx = async <T>(uid: string, fn: (tx: Tx) => Promise<T>) =>
  db.tx(async (tx) => {
    await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
    await tx.q('set local role authenticated');
    return fn(tx);
  });

function p95(ms: number[]) {
  const s = [...ms].sort((a, b) => a - b);
  return Math.round(s[Math.floor(s.length * 0.95)]! * 10) / 10;
}

async function measure(name: string, runs: number, fn: () => Promise<unknown>) {
  log(`measure ${name}`);
  const times: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t = performance.now();
    await fn();
    times.push(performance.now() - t);
  }
  results[name] = { p95_ms: p95(times), avg_ms: Math.round((times.reduce((a, b) => a + b, 0) / runs) * 10) / 10, runs };
  return p95(times);
}

beforeAll(async () => {
  db = await freshDb();
}, 600_000);

describe('AC-95 load', () => {
  it('ingests 5000 applications (one day of traffic)', async () => {
    const t = performance.now();
    await db.tx(async (tx) => {
      for (let i = 0; i < 5000; i++) {
        await tx.q('select public.ingest_application($1, $2, $3)', [
          'demo-room2-tilda-key-000000001',
          `load-${i}`,
          { name: `Yuklama ${i}`, phone: `+99888${String(1000000 + (i % 4000)).slice(-7)}`, answers: { yosh: '30' } },
        ]);
        // The intake limit is 120/minute per source (spec 8.1); a day spreads these over 24 h, so age the window.
        if (i % 100 === 0) {
          await tx.q(
            `update public.lead_applications set received_at = received_at - interval '2 minutes' where received_at > now() - interval '1 minute'`,
          );
        }
      }
    });
    const ms = performance.now() - t;
    log(`ingest done ${Math.round(ms)} ms`);
    results.ingest_5000 = {
      total_s: Math.round(ms / 100) / 10,
      per_application_ms: Math.round((ms / 5000) * 100) / 100,
    };
    // 5000/day is one application every ~17 s; even 50 ms each is 300x headroom.
    expect(ms / 5000).toBeLessThan(200);
  }, 600_000);

  it('100 000 leads: queue, lists, room panel and report stay fast', async () => {
    await db.tx(async (tx) => {
      await tx.exec(`
        insert into public.customers (phone_e164, full_name)
        select '+99877' || lpad(g::text, 7, '0'), 'Mijoz ' || g from generate_series(1, 100000) g;
        insert into public.leads (customer_id, room_id, source_id, stage, assigned_to, assigned_at, full_name, created_at,
                                  attempts_count, first_attempt_at, lost_kind, closed_at, refuse_reason_id)
        select c.id,
               case when g % 3 = 0 then '${DEMO_ROOMS.room3}'::uuid else '${DEMO_ROOMS.room2}'::uuid end,
               '00000000-0000-4000-8000-000000000501',
               st.stage,
               case when g % 3 = 0 then '${U.aziz}'::uuid when g % 2 = 0 then '${U.dilnoza}'::uuid else '${U.kamola}'::uuid end,
               now() - (g % 90) * interval '1 day',
               c.full_name,
               now() - (g % 90) * interval '1 day' - interval '1 hour',
               case when st.stage = 'new' then 0 else 1 end,
               case when st.stage = 'new' then null else now() - (g % 90) * interval '1 day' end,
               case when st.stage = 'lost' then 'refused'::public.lost_kind end,
               case when st.stage = 'lost' then now() - (g % 90) * interval '1 day' end,
               case when st.stage = 'lost' then (select id from public.refuse_reasons order by sort limit 1) end
        from (select c.*, row_number() over (order by c.id) as g from public.customers c where c.full_name like 'Mijoz %') c
        cross join lateral (select (case when c.g % 50 = 0 then 'new' when c.g % 7 = 0 then 'callback' else 'lost' end)::public.lead_stage as stage) st;
        insert into public.tasks (lead_id, kind, due_at, assignee_id)
        select id, 'callback', now() + (random() * 72) * interval '1 hour', assigned_to from public.leads where stage = 'callback' and assigned_to is not null
        on conflict do nothing;
        analyze;
      `);
    });
    log('bulk insert done');
    const total = (await db.tx((tx) => tx.q<{ n: number }>('select count(*)::int as n from public.leads')))[0]!.n;
    results.leads_in_db = total;
    expect(total).toBeGreaterThan(100_000);

    const queue = await measure('operator_queue', 10, () =>
      asUserTx(U.dilnoza, (tx) =>
        tx.q('select * from public.v_queue where assigned_to = auth.uid() order by queue_group, queue_sort limit 200'),
      ),
    );
    const list = await measure('manager_all_leads_page', 10, () =>
      asUserTx(U.manager2, async (tx) => {
        await tx.q('select * from public.v_leads v where v.room_id = $1 order by v.created_at desc limit 50', [
          DEMO_ROOMS.room2,
        ]);
        await tx.q('select count(*)::int from public.leads v where v.room_id = $1', [DEMO_ROOMS.room2]);
      }),
    );
    const room = await measure('manager_room_unassigned', 10, () =>
      asUserTx(U.manager2, (tx) =>
        tx.q(
          `select * from public.v_leads where room_id = $1 and assigned_to is null and stage = 'new' order by created_at limit 300`,
          [DEMO_ROOMS.room2],
        ),
      ),
    );
    const report = await measure('director_report_14_days', 5, () =>
      asUserTx(U.director, (tx) =>
        tx.q(`select * from public.v_daily_metrics where day > (now() at time zone 'Asia/Tashkent')::date - 14`),
      ),
    );
    // S19 analytics over 30 days (AC-110, AC-111, AC-112).
    const { speedToLead, funnel, lostReasons } = await import('@/features/reports/analytics');
    const from = new Date(Date.now() - 29 * 86400_000).toISOString().slice(0, 10);
    const speedMs = await measure('analytics_speed_30_days', 3, () => asUserTx(U.director, (tx) => speedToLead(tx, { from, room: null })));
    const funnelMs = await measure('analytics_funnel_30_days', 3, () => asUserTx(U.director, (tx) => funnel(tx, { from, room: null })));
    const lostMs = await measure('analytics_lost_30_days', 3, () => asUserTx(U.director, (tx) => lostReasons(tx, { from, room: null })));
    const analytics = speedMs + funnelMs + lostMs;
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/load.json', JSON.stringify(results, null, 2));
    console.log(JSON.stringify(results, null, 2));
    // Budget from spec 10: page p95 < 1.5 s; the query is only part of it.
    expect(queue).toBeLessThan(1500);
    expect(analytics).toBeLessThan(3000);
    expect(list).toBeLessThan(1500);
    expect(room).toBeLessThan(1500);
    expect(report).toBeLessThan(5000);
  }, 1_200_000);
});
