// Two people work with the same client at the same moment: does Postgres report a deadlock?
// PGlite has one connection, so npm run test:db cannot run this race. Needs a LOCAL test Postgres 16 (superuser, not a tunnel):
//   RACE_PG_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/race-task-locks.mjs
// It creates two new databases with fake data, the migrations without and with the fix, and leaves them there.
// Exit code 0: the deadlock is there before the fix and is gone after it.
import { readFile, readdir } from 'node:fs/promises';
import postgres from 'postgres';

const FIX = '20261226030000_task_lock_order.sql';
const url = new URL(process.env.RACE_PG_URL ?? '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
  throw new Error('RACE_PG_URL must be a local Postgres');

const open = (database, max = 1) =>
  postgres(url.href, {
    // Without this a "?host=" in the address would win over the check above.
    host: url.hostname,
    port: Number(url.port) || 5432,
    database,
    max,
    onnotice: () => {},
    connection: { deadlock_timeout: '100ms' },
  });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const names = (await readdir('supabase/migrations')).filter((n) => n.endsWith('.sql')).sort();

async function migrate(database, files) {
  const sql = open(database);
  for (const name of files) await sql.unsafe(await readFile(`supabase/migrations/${name}`, 'utf8')).simple();
  await sql.end();
}

const ROP = '00000000-0000-4000-8000-0000000000f1';
const later = (hours) => new Date(Date.now() + hours * 3600_000).toISOString();

/** Functions that begin with the task, and functions that begin with the lead. */
const RUN = {
  reschedule_task: (tx, c) => tx`select public.reschedule_task(${c.call}, ${later(5)})`,
  complete_task: (tx, c) => tx`select public.complete_task(${c.other})`,
  'change_stage(callback)': (tx, c) =>
    tx`select public.change_stage(${c.lead}, 'callback', ${tx.json({ due_at: later(3) })})`,
  'change_stage(refused)': (tx, c) =>
    tx`select public.change_stage(${c.lead}, 'refused', ${tx.json({ reason: 'expensive' })})`,
  'close_task(call)': (tx, c) => tx`select public.close_task(${c.call}, ${tx.json({ next_due_at: later(3) })})`,
  'close_task(other)': (tx, c) => tx`select public.close_task(${c.other}, ${tx.json({ next_due_at: later(3) })})`,
};
/** Pairs that change the same task. */
const PAIRS = [
  ['reschedule_task', 'change_stage(callback)'],
  ['reschedule_task', 'close_task(call)'],
  ['complete_task', 'change_stage(refused)'],
  ['complete_task', 'close_task(other)'],
];

async function race(database) {
  const sql = open(database, 4);
  await sql`insert into public.users (id, login, full_name, role, room_id)
    select ${ROP}, 'race.rop', 'Race Rop', 'rop', id from public.rooms order by created_at limit 1`;
  // Holds a task for a moment after it is written, so the two transactions always meet.
  await sql
    .unsafe(
      `create function app_private.race_pause() returns trigger language plpgsql as
         $$ begin perform pg_sleep(0.4); return null; end $$;
       create trigger race_pause after update on public.tasks for each statement execute function app_private.race_pause()`,
    )
    .simple();

  const asRop = (name, client) =>
    sql
      .begin(async (tx) => {
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: ROP })}, true)`;
        await tx`set local role authenticated`;
        await RUN[name](tx, client);
      })
      .then(
        () => 'ok',
        (e) => (e.code === '40P01' ? 'DEADLOCK' : e.message.split(':')[0]),
      );

  let n = 0;
  async function newClient() {
    const [c] = await sql`insert into public.customers (full_name, phone_e164)
      values ('Race client', ${'+99899' + String(++n).padStart(7, '0')}) returning id`;
    const [l] = await sql`insert into public.leads (customer_id, source_id, room_id)
      select ${c.id}, s.id, u.room_id from public.sources s, public.users u where u.id = ${ROP} limit 1 returning id`;
    const [call] =
      await sql`insert into public.tasks (lead_id, kind, due_at) values (${l.id}, 'call', now()) returning id`;
    const [other] = await sql`insert into public.tasks (lead_id, kind, title, due_at)
      values (${l.id}, 'other', 'Hujjat', now()) returning id`;
    return { lead: l.id, call: call.id, other: other.id };
  }

  const lines = [];
  for (const [first, second] of PAIRS.flatMap(([a, b]) => [
    [a, b],
    [b, a],
  ])) {
    const client = await newClient();
    const one = asRop(first, client);
    await wait(150);
    const ends = await Promise.all([one, asRop(second, client)]);
    lines.push(`  ${first}: ${ends[0]}  |  then ${second}: ${ends[1]}`);
  }
  await sql.end();
  return lines;
}

const admin = open(url.pathname.slice(1) || 'postgres');
const [before, after] = ['before', 'after'].map((state) => `ajr_race_${Date.now()}_${state}`);
try {
  await admin`create database ${admin(before)}`;
  await migrate(
    before,
    names.filter((name) => name < FIX),
  );
  await admin`create database ${admin(after)} template ${admin(before)}`;
  await migrate(
    after,
    names.filter((name) => name >= FIX),
  );
  const [old, fixed] = await Promise.all([race(before), race(after)]);
  const [was, now] = [old, fixed].map((lines) => lines.filter((line) => line.includes('DEADLOCK')).length);
  console.log(
    ['Before the fix:', ...old, 'After the fix:', ...fixed, `Deadlocks: ${was} before, ${now} after`].join('\n'),
  );
  process.exitCode = was > 0 && now === 0 ? 0 : 1;
} finally {
  await admin.end();
}
