// Two people work with the same client at the same moment: does Postgres report a deadlock?
// PGlite has one connection, so npm run test:db cannot run this race. Needs a LOCAL test Postgres 16 (superuser, not a tunnel):
//   RACE_PG_URL=postgres://postgres@127.0.0.1:5432/postgres node scripts/race-task-locks.mjs
// For each fix it creates two new databases with fake data, the migrations before the fix and all of them, and leaves
// them there. Exit code 0: every deadlock is there before its fix and is gone now.
import { readFile, readdir } from 'node:fs/promises';
import postgres from 'postgres';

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
  save_customer_profile: (tx, c) => tx`select public.save_customer_profile(${c.lead}, ${tx.json({ since: '1 oy' })})`,
  save_illness: (tx, c) => tx`select public.save_illness(${c.lead}, 'bosim', ${tx.json({ symptoms: ['Belgi'] })})`,
  save_script_answer: (tx, c) => tx`select public.save_script_answer(${c.lead}, 'bosim:1', 'Ha')`,
  save_contact: (tx, c) =>
    tx`select public.save_contact(${c.lead}, ${tx.json({ name: 'Qarindoshi', phone: '+998971112233' })})`,
  update_lead: (tx, c) => tx`select public.update_lead(${c.lead}, ${tx.json({ full_name: 'Yangi ism' })})`,
  'change_stage(no_answer)': (tx, c) => tx`select public.change_stage(${c.lead}, 'no_answer', ${tx.json({})})`,
  // The PBX says that nobody answered: the lead becomes "Ko'tarmadi" by itself.
  log_call: async (tx, c) => {
    await tx`reset role`;
    const [r] =
      await tx`select public.log_call(${tx.json({ call_id: c.lead, phone: c.phone, ext: '901', status: 'no_answer' })}) as r`;
    const [l] = await tx`select attempts from public.leads where id = ${c.lead}`;
    if (l.attempts !== 1) throw new Error(`ATTEMPTS_${l.attempts}: ${JSON.stringify(r.r)}`);
  },
  // The webhook has no user: it runs as the owner of the database.
  'new application': async (tx, c) => {
    await tx`reset role`;
    await tx`select app_private.ingest(${c.source}, ${tx.json({ phone: c.phone })}, null, 'lidlar')`;
  },
};
const FIXES = [
  {
    file: '20261226040000_task_lock_order.sql',
    // Pairs that change the same task.
    pairs: [
      ['reschedule_task', 'change_stage(callback)'],
      ['reschedule_task', 'close_task(call)'],
      ['complete_task', 'change_stage(refused)'],
      ['complete_task', 'close_task(other)'],
    ],
  },
  {
    file: '20261227010000_customer_lock_order.sql',
    // One saves the questionnaire or a contact; the client applies again, or a colleague works on the same card.
    pairs: [
      ['save_customer_profile', 'new application'],
      ['save_illness', 'new application'],
      ['save_script_answer', 'new application'],
      ['save_contact', 'new application'],
      ['save_customer_profile', 'change_stage(callback)'],
      ['save_contact', 'update_lead'],
      // The operator presses "Ko'tarmadi" (or saves an answer) while the PBX reports the same call.
      ['log_call', 'change_stage(no_answer)'],
      ['log_call', 'save_contact'],
    ],
  },
];

async function race(database, pairs) {
  const sql = open(database, 4);
  await sql`insert into public.users (id, login, full_name, role, room_id, sip_ext)
    select ${ROP}, 'race.rop', 'Race Rop', 'rop', id, '901' from public.rooms order by created_at limit 1`;
  // Holds a task (or the lead, before the client's answers are written) for a moment, so the two transactions always meet.
  await sql
    .unsafe(
      `create function app_private.race_pause() returns trigger language plpgsql as
         $$ begin perform pg_sleep(0.4); return null; end $$;
       create trigger race_pause after update on public.tasks for each statement execute function app_private.race_pause();
       create trigger race_pause before insert on public.customer_profile for each statement execute function app_private.race_pause();
       create trigger race_pause after insert on public.calls for each statement execute function app_private.race_pause();
       create trigger race_pause before insert on public.customer_contacts for each statement execute function app_private.race_pause()`,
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
    const phone = '+99899' + String(++n).padStart(7, '0');
    const [c] =
      await sql`insert into public.customers (full_name, phone_e164) values ('Race client', ${phone}) returning id`;
    const [l] = await sql`insert into public.leads (customer_id, source_id, room_id, owner_id)
      select ${c.id}, s.id, u.room_id, u.id from public.sources s, public.users u where u.id = ${ROP} and s.is_active limit 1 returning id, source_id`;
    const [call] =
      await sql`insert into public.tasks (lead_id, kind, due_at) values (${l.id}, 'call', now()) returning id`;
    const [other] = await sql`insert into public.tasks (lead_id, kind, title, due_at)
      values (${l.id}, 'other', 'Hujjat', now()) returning id`;
    return { lead: l.id, source: l.source_id, phone, call: call.id, other: other.id };
  }

  const lines = [];
  for (const [first, second] of pairs.flatMap(([a, b]) => [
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
const deadlocks = (lines) => lines.filter((line) => line.includes('DEADLOCK')).length;
let good = true;
try {
  for (const { file, pairs } of FIXES) {
    const [before, after] = ['before', 'after'].map((state) => `ajr_race_${Date.now()}_${state}`);
    await admin`create database ${admin(before)}`;
    await migrate(
      before,
      names.filter((name) => name < file),
    );
    await admin`create database ${admin(after)} template ${admin(before)}`;
    await migrate(
      after,
      names.filter((name) => name >= file),
    );
    const [old, now] = await Promise.all([race(before, pairs), race(after, pairs)]);
    console.log(
      [`${file}: before`, ...old, 'now', ...now, `Deadlocks: ${deadlocks(old)} before, ${deadlocks(now)} now`].join(
        '\n',
      ),
    );
    // Whoever comes second may find the task closed; any other error means that the pair was not really tried.
    good &&= deadlocks(old) > 0 && now.every((line) => line.match(/: (ok|TASK_CLOSED)(?=$|  \|)/g)?.length === 2);
  }
  process.exitCode = good ? 0 : 1;
} finally {
  await admin.end();
}
