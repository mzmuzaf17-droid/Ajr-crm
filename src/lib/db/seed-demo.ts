import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Driver, Tx } from './driver';

/** Demo password for every seeded account (demo and tests only, never production). */
export const DEMO_PASSWORD = 'demo12345';
export const DEMO_TOKEN = 'demo-token';

export const DEMO_USERS = {
  admin: '00000000-0000-4000-8000-000000000001',
  director: '00000000-0000-4000-8000-000000000002',
  manager2: '00000000-0000-4000-8000-000000000003',
  manager3: '00000000-0000-4000-8000-000000000004',
  dilnoza: '00000000-0000-4000-8000-000000000011',
  kamola: '00000000-0000-4000-8000-000000000012',
  jasur: '00000000-0000-4000-8000-000000000013',
  aziz: '00000000-0000-4000-8000-000000000021',
  malika: '00000000-0000-4000-8000-000000000022',
} as const;

export const DEMO_ROOMS = {
  room2: '00000000-0000-4000-8000-000000000201',
  room3: '00000000-0000-4000-8000-000000000301',
};

const NAMES = [
  'Gulnora Rahimova',
  'Bekzod Halimov',
  'Zarina Qosimova',
  'Madina Yusupova',
  'Nilufar Saidova',
  'Akmal Rasulov',
  'Dildora Ismoilova',
  'Rustam Qodirov',
  'Shahzod Tursunov',
  'Lola Karimova',
  'Sherzod Aminov',
  'Oybek Nurmatov',
  'Feruza Xolmatova',
  'Sanjar Abdullayev',
  'Munisa Ergasheva',
  'Javlon Sobirov',
  'Shahnoza Mirzayeva',
  'Ulug‘bek Qayumov',
  'Kamila Tojiyeva',
  'Doniyor Hamidov',
  'Nodira Saidova',
  'Otabek Yuldashev',
  'Zuhra Pulatova',
  'Behruz Karimov',
  'Mohira Azimova',
  'Sardor Qurbonov',
  'Iroda Valiyeva',
  'Anvar Toshpulatov',
  'Sevara Nematova',
  'Ilhom Xasanov',
];
const PRODUCTS = ['AJR Qora Sedana', 'AJR MEN', 'AJR Women', 'AJR Kids', 'Estet', 'Omega'];

function fakePhone(i: number): string {
  // +998 9X 7YY ZZ ZZ — clearly synthetic block.
  const n = String(7000000 + i * 1379).padStart(7, '0');
  return `+99899${n}`;
}

async function as<T>(tx: Tx, uid: string, fn: () => Promise<T>): Promise<T> {
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  await tx.q('set local role authenticated');
  try {
    return await fn();
  } finally {
    await tx.q('reset role');
  }
}

export async function seedDemo(driver: Driver) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const tokenHash = createHash('sha256').update(DEMO_TOKEN).digest('hex');

  await driver.tx(async (tx) => {
    await tx.q(
      `insert into app_private.credentials (profile_id, password_hash) select id, $1 from public.profiles on conflict do nothing`,
      [hash],
    );
    await tx.q(`update public.sources set secret_hash = $1 where public_key like 'demo-%'`, [tokenHash]);

    const ids: string[] = [];
    const ingest = async (key: string, i: number, extra: Record<string, unknown> = {}) => {
      const [r] = await tx.q<{ res: { lead_id?: string } }>(`select public.ingest_application($1, $2, $3) as res`, [
        key,
        `demo-${key}-${i}`,
        {
          name: NAMES[i % NAMES.length],
          phone: fakePhone(i),
          product: PRODUCTS[i % PRODUCTS.length],
          utm: { utm_source: i % 2 ? 'instagram' : 'facebook', utm_campaign: 'kuz-aksiya' },
          answers: { yosh: String(25 + (i % 30)), 'Qanday muammo bezovta qiladi?': 'Immunitet', homiladorlik: 'yo‘q' },
          ...extra,
        },
      ]);
      ids.push(r!.res.lead_id!);
      return r!.res.lead_id!;
    };

    const room2: string[] = [];
    for (let i = 0; i < 22; i++) room2.push(await ingest('demo-room2-tilda-key-000000001', i));
    const room3: string[] = [];
    for (let i = 22; i < 28; i++) room3.push(await ingest('demo-room3-tilda-key-000000003', i));
    for (let i = 28; i < 30; i++) await ingest('demo-noroom-tilda-key-00000004', i);
    // A returning customer: same phone as lead #5 comes again through the FB form.
    const returning = await ingest('demo-room2-fbform-key-00000002', 5, { name: NAMES[5] });

    // Spread creation times over the last two weeks for the report.
    await tx.q(
      `update public.leads set created_at = now() - make_interval(days => (abs(hashtext(id::text)) % 12) + 1, hours => abs(hashtext(id::text)) % 7)
       where id = any($1::uuid[])`,
      [room2.slice(0, 14)],
    );
    await tx.q(`update public.leads set created_at = now() - interval '47 minutes' where id = $1`, [room2[20]]);
    await tx.q(
      `update public.lead_applications a set received_at = l.created_at from public.leads l where l.id = a.lead_id`,
    );

    const sam = await tx.q<{ region: string; district: string }>(
      `select r.id as region, d.id as district from public.regions r join public.districts d on d.region_id = r.id
       where r.name = 'Samarqand' and d.name = 'Urgut'`,
    );
    const products = await tx.q<{ id: string; name: string }>(`select id, name from public.products order by sort`);
    const pid = (name: string) => products.find((p) => p.name === name)!.id;
    const version = async (lead: string) =>
      (await tx.q<{ version: number }>('select version from public.leads where id = $1', [lead]))[0]!.version;
    const stage = (lead: string, to: string, payload: Record<string, unknown> = {}) =>
      tx.q('select public.change_stage($1, $2, $3, null)', [lead, to, payload]);
    const call = (lead: string) => tx.q('select public.log_call_attempt($1)', [lead]);
    const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
    const makeOrder = async (lead: string, ord: string, items: [string, number, string][]) => {
      await tx.q('select public.update_lead_fields($1, $2, null)', [
        lead,
        {
          region_id: sam[0]!.region,
          district_id: sam[0]!.district,
          street_address: 'Navoiy ko‘chasi 12',
          landmark: 'Bozor yonida',
        },
      ]);
      for (const [name, qty, kind] of items) {
        await tx.q('select public.set_cart_item($1, $2, $3, $4, null, $5)', [
          lead,
          pid(name),
          qty,
          kind,
          await version(lead),
        ]);
      }
      await call(lead);
      await stage(lead, 'ordered', { ord_number: ord });
    };

    // Manager of room 2 distributes three batches.
    await as(tx, DEMO_USERS.manager2, async () => {
      await tx.q('select public.assign_leads($1::uuid[], $2)', [room2.slice(0, 9), DEMO_USERS.dilnoza]);
      await tx.q('select public.assign_leads($1::uuid[], $2)', [room2.slice(9, 15), DEMO_USERS.kamola]);
    });
    await as(tx, DEMO_USERS.manager3, () =>
      tx.q('select public.assign_leads($1::uuid[], $2)', [room3.slice(0, 4), DEMO_USERS.aziz]),
    );

    const [d0, d1, d2, d3, d4, d5, d6, d7] = room2 as [string, string, string, string, string, string, string, string];
    await as(tx, DEMO_USERS.dilnoza, async () => {
      await call(d0);
      await stage(d0, 'no_answer');
      await call(d1);
      await stage(d1, 'callback', { due_at: inHours(0.05), note: 'Pul tushsa olaman degan' });
      await call(d2);
      await stage(d2, 'callback', { due_at: inHours(20), note: 'Omega’ni ham taklif qilish' });
      await makeOrder(d3, 'ORD-48213', [
        ['AJR Qora Sedana', 2, 'lead'],
        ['Omega', 1, 'base'],
      ]);
      await makeOrder(d4, 'ORD-48214', [['AJR Women', 2, 'standard']]);
      await call(d5);
      const reason = await tx.q<{ id: string }>(`select id from public.refuse_reasons where name = 'Qimmat'`);
      await stage(d5, 'lost', { lost_kind: 'refused', refuse_reason_id: reason[0]!.id });
      await call(d6);
      await stage(d6, 'no_answer');
      const [t] = await tx.q<{ id: string }>(`select id from public.tasks where lead_id = $1 and status = 'open'`, [
        d6,
      ]);
      await tx.q('select public.complete_task($1)', [t!.id]); // -> "Keyingi qadam yo'q" (red)
      await tx.q('select public.post_message($1, $2, $3)', [
        d1,
        'Mijoz ertalab band, tushdan keyin qo‘ng‘iroq qilaman.',
        [],
      ]);
    });
    void d7;

    const [k0, k1, k2] = room2.slice(9) as [string, string, string];
    await as(tx, DEMO_USERS.kamola, async () => {
      await makeOrder(k0, 'ORD-48190', [['AJR MEN', 3, 'lead']]);
      await call(k1);
      await stage(k1, 'callback', { due_at: inHours(3) });
      await call(k2);
      await stage(k2, 'no_answer');
    });

    await as(tx, DEMO_USERS.manager2, async () => {
      await tx.q('select public.review_order($1, $2, $3, null)', [d4, 'confirm', {}]);
      await tx.q('select public.review_order($1, $2, $3, null)', [k0, 'confirm', {}]);
      await tx.q('select public.post_message($1, $2, $3)', [
        d1,
        '@Dilnoza mijoz kiruvchi liniyaga qo‘ng‘iroq qildi, iltimos qayta qo‘ng‘iroq qiling.',
        [DEMO_USERS.dilnoza],
      ]);
    });

    const [a0, a1] = room3 as [string, string];
    await as(tx, DEMO_USERS.aziz, async () => {
      await makeOrder(a0, 'ORD-48100', [['Estet', 2, 'lead']]);
      await call(a1);
      await stage(a1, 'callback', { due_at: inHours(1) });
    });
    await as(tx, DEMO_USERS.manager3, () => tx.q('select public.review_order($1, $2, $3, null)', [a0, 'confirm', {}]));

    // History for control screens: one callback 4 days overdue (manager "Diqqat"), confirmed orders spread over days.
    await tx.q(`update public.tasks set due_at = now() - interval '4 days' where lead_id = $1 and status = 'open'`, [
      d1,
    ]);
    await tx.q(
      `update public.tasks set due_at = now() - interval '10 minutes', due_notified_at = null where lead_id = $1 and status = 'open'`,
      [k1],
    );
    await tx.q(`select public.run_jobs()`);

    // Keep the history consistent with the back-dated leads (demo only; the journal is append-only in normal use).
    await tx.q('alter table public.lead_events disable trigger lead_events_append_only');
    await tx.q(
      `update public.lead_events e set created_at = l.created_at + (e.created_at - first.t)
       from public.leads l, lateral (select min(created_at) as t from public.lead_events where lead_id = l.id) first
       where e.lead_id = l.id and l.created_at < first.t - interval '1 hour'`,
    );
    await tx.q('alter table public.lead_events enable trigger lead_events_append_only');
    await tx.q(
      `update public.messages m set created_at = l.created_at + (m.created_at - now()) + interval '2 hours'
       from public.leads l where l.id = m.lead_id and l.created_at < now() - interval '1 day'`,
    );
    // Time in stage (S18) follows the back-dated history.
    await tx.q(
      `update public.leads l set stage_changed_at = coalesce(
         (select max(e.created_at) from public.lead_events e where e.lead_id = l.id and e.kind in ('stage_changed', 'reopened')),
         l.created_at)`,
    );
    // Demo call script (S22).
    await tx.q(
      `insert into public.call_script_steps (sort, title, body) values
         (1, 'Salomlashish', 'Assalomu alaykum! AJR Sedana kompaniyasidan, ismim … . Siz saytimizda ariza qoldirgan edingiz.'),
         (2, 'Ehtiyojni aniqlash', 'Qaysi mahsulot qiziqtirdi? Kim uchun olmoqchisiz? Avval ishlatganmisiz?'),
         (3, 'Taklif', 'Mahsulot foydasi, narxi va yetkazib berish shartlarini aytish.'),
         (4, 'E’tirozlar', 'Qimmat — kurs narxi va natijani tushuntirish; o‘ylab ko‘raman — qayta qo‘ng‘iroq vaqtini kelishish.'),
         (5, 'Yakunlash', 'Manzil, mo‘ljal va yetkazib berish kunini tasdiqlash, rahmat aytish.')`,
    );
    // Demo plans (S21): this month for the active operators.
    await tx.q(
      `insert into public.operator_plans (profile_id, month, orders_target, sum_target)
       select p.id, date_trunc('month', now() at time zone 'Asia/Tashkent')::date, 20, 15000000 from public.profiles p where p.role = 'operator' and p.is_active`,
    );
    // Demo tags (S18): the admin keeps this list in Settings.
    const tags = await tx.q<{ id: string; name: string }>(
      `insert into public.tags (name, color, sort) values ('VIP', '#7C3AED', 1), ('Qayta mijoz', '#0EA5E9', 2), ('Shoshilinch', '#DC2626', 3)
       returning id, name`,
    );
    const tag = (n: string) => tags.find((t) => t.name === n)!.id;
    await tx.q(
      `insert into public.lead_tags (lead_id, tag_id, created_by) values ($1, $2, $5), ($3, $4, $5), ($1, $4, $5)`,
      [room2[0], tag('VIP'), returning, tag('Qayta mijoz'), DEMO_USERS.manager2],
    );
    await tx.q(`insert into public.lead_tags (lead_id, tag_id, created_by) values ($1, $2, $3)`, [room2[3], tag('Shoshilinch'), DEMO_USERS.dilnoza]);
  });
}
