import { createHash } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Driver, Tx } from './driver';

/** Demo password for every seeded account (demo and tests only, never production). */
export const DEMO_PASSWORD = 'demo12345';
export const DEMO_TOKEN = 'demo-token';

export const DEMO_USERS = {
  admin: '00000000-0000-4000-8000-000000000001',
  rop: '00000000-0000-4000-8000-000000000003',
  operator: '00000000-0000-4000-8000-000000000011',
  operator2: '00000000-0000-4000-8000-000000000012',
  logistics: '00000000-0000-4000-8000-000000000021',
} as const;

/** The default room created by the migrations. */
export const DEMO_ROOM = '00000000-0000-4000-8000-000000000201';

export const DEMO_SOURCES = {
  manual: '00000000-0000-4000-8000-000000000500',
  website: '00000000-0000-4000-8000-000000000501',
  facebook: '00000000-0000-4000-8000-000000000502',
  instagram: '00000000-0000-4000-8000-000000000503',
  telegram: '00000000-0000-4000-8000-000000000504',
} as const;

const FIRST = [
  'Gulnora',
  'Bekzod',
  'Zarina',
  'Madina',
  'Nilufar',
  'Akmal',
  'Dildora',
  'Rustam',
  'Shahzod',
  'Lola',
  'Sherzod',
  'Oybek',
  'Feruza',
  'Sanjar',
  'Munisa',
  'Javlon',
  'Shahnoza',
  'Kamila',
  'Doniyor',
  'Nodira',
  'Otabek',
  'Zuhra',
  'Behruz',
  'Mohira',
  'Sardor',
  'Iroda',
  'Anvar',
  'Sevara',
  'Ilhom',
  'Malika',
];
const LAST = [
  'Rahimova',
  'Halimov',
  'Qosimova',
  'Yusupova',
  'Saidova',
  'Rasulov',
  'Ismoilova',
  'Qodirov',
  'Tursunov',
  'Karimova',
  'Aminov',
  'Nurmatov',
];
const REGIONS = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Samarqand',
  'Farg‘ona',
  'Andijon',
  'Namangan',
  'Buxoro',
  'Qashqadaryo',
];
const NOTES = [
  'Qo‘shma og‘riq haqida so‘radi',
  'Narxini bilmoqchi',
  'Immunitet uchun',
  'Bolasi uchun so‘radi',
  'Oldin ham olgan',
];
const PROBLEMS = ['Bo‘g‘im og‘rig‘i', 'Immunitet', 'Charchoq', 'Qon bosimi', 'Bolaning ishtahasi', 'Uyqusizlik'];
const NOTES2 = [
  'Ishda ekan, tushdan keyin qo‘ng‘iroq qilishni so‘radi.',
  'Narxini aytdim, oilasi bilan maslahatlashadi.',
  'Oldin olgan, natijasi yoqqan.',
  'Kechqurun 19:00 dan keyin qulay.',
];
const PRICE: Record<number, number> = { 1: 400000, 2: 750000, 3: 850000, 4: 950000, 5: 1150000 };

/** Deterministic pseudo-random (same demo data on every build). */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

/** +998 99 7YY ZZ ZZ — clearly synthetic block. */
export function fakePhone(i: number): string {
  return `+99899${String(7000000 + i * 1379).padStart(7, '0')}`;
}

export async function seedDemo(driver: Driver, opts: { leads?: number } = {}) {
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const tokenHash = createHash('sha256').update(DEMO_TOKEN).digest('hex');
  const r = rng(42);
  const N = opts.leads ?? 220;

  await driver.tx(async (tx) => {
    await tx.q(
      `insert into public.users (id, login, full_name, role, room_id) values
         ($1, 'admin', 'Muzaffar (admin)', 'admin', null),
         ($2, 'operator', 'Dilnoza Karimova', 'operator', $5),
         ($3, 'operator2', 'Kamola Nazarova', 'operator', $5),
         ($4, 'rop', 'Bobur Aliyev', 'rop', $5),
         ($6, 'logistika', 'Jasur Logistika', 'logistics', null)`,
      [
        DEMO_USERS.admin,
        DEMO_USERS.operator,
        DEMO_USERS.operator2,
        DEMO_USERS.rop,
        DEMO_ROOM,
        DEMO_USERS.logistics,
      ],
    );
    // Plans for this month (so'm).
    await tx.q(
      `insert into public.plans (user_id, month, amount, set_by) values
         ($1, date_trunc('month', now() at time zone 'Asia/Tashkent')::date, 30000000, $3),
         ($2, date_trunc('month', now() at time zone 'Asia/Tashkent')::date, 25000000, $3)`,
      [DEMO_USERS.operator, DEMO_USERS.operator2, DEMO_USERS.rop],
    );
    await tx.q(`insert into app_private.credentials (user_id, password_hash) select id, $1 from public.users`, [hash]);
    await tx.q(
      `insert into public.sources (id, name, kind, public_key, secret_hash) values
         ($1, 'Sayt formasi', 'website', 'demo-website', $5),
         ($2, 'Facebook forma', 'facebook', 'demo-facebook', $5),
         ($3, 'Instagram forma', 'instagram', 'demo-instagram', $5),
         ($4, 'Telegram bot', 'telegram', 'demo-telegram', $5)`,
      [DEMO_SOURCES.website, DEMO_SOURCES.facebook, DEMO_SOURCES.instagram, DEMO_SOURCES.telegram, tokenHash],
    );
    const products = (await tx.q<{ id: string }>('select id from public.products order by sort')).map((p) => p.id);
    // B3.1: sample caution rules (demo text only, not medical advice).
    await tx.q(
      `insert into public.product_cautions (product_id, pregnancy, allergy, min_age, updated_by)
       select id, 'Namuna: avval shifokoridan so‘rasin', 'Namuna: baliqqa allergiyasi bo‘lsa taklif qilmang', null, $1::uuid
         from public.products where name = 'AJR Sedana Omega'`,
      [DEMO_USERS.admin],
    );
    // B3.3: sample objections (demo text only).
    await tx.q(
      `insert into public.product_objections (product_id, question, answer, sort, updated_by)
       select p.id, v.question, v.answer, v.sort, $1::uuid
         from (values
           (null, 'O‘ylab ko‘raman', 'Namuna: albatta. Qaysi tomoni o‘ylantiryapti, narximi yoki tarkibi? Shunga javob beray.', 0),
           (null, 'Kuryerga ishonmayman', 'Namuna: pulni mahsulotni qo‘lingizga olib, ko‘rgandan keyin berasiz.', 1),
           ('AJR Sedana Men', 'Qimmat ekan', 'Namuna: bir dona necha kunga yetishini va kuniga qancha tushishini ayting.', 0)
         ) v (product, question, answer, sort)
         left join public.products p on p.name = v.product`,
      [DEMO_USERS.admin],
    );
    const sources = [
      DEMO_SOURCES.website,
      DEMO_SOURCES.facebook,
      DEMO_SOURCES.facebook,
      DEMO_SOURCES.instagram,
      DEMO_SOURCES.instagram,
      DEMO_SOURCES.telegram,
      DEMO_SOURCES.manual,
    ];
    const ops = [DEMO_USERS.operator, DEMO_USERS.operator, DEMO_USERS.operator2];
    const now = Date.now();
    const H = 3600_000;

    for (let i = 0; i < N; i++) {
      // More leads recently; spread over ~45 days.
      const ageH = i < 8 ? r() * 3 : Math.pow(r(), 1.6) * 45 * 24;
      const created = new Date(now - ageH * H);
      const roll = r();
      type St = 'new' | 'no_answer' | 'consulting' | 'callback' | 'almost' | 'confirmed' | 'refused' | 'invalid';
      let stage: St;
      if (i < 8) stage = 'new';
      else if (ageH < 48)
        stage = (['no_answer', 'consulting', 'callback', 'confirmed', 'no_answer', 'almost'] as St[])[
          Math.floor(r() * 6)
        ]!;
      else
        stage =
          roll < 0.3
            ? 'confirmed'
            : roll < 0.5
              ? 'refused'
              : roll < 0.56
                ? 'invalid'
                : roll < 0.7
                  ? 'callback'
                  : roll < 0.8
                    ? 'consulting'
                    : roll < 0.9
                      ? 'no_answer'
                      : 'confirmed';
      const product = products[Math.floor(r() * products.length)]!;
      const source = sources[Math.floor(r() * sources.length)]!;
      const name = `${FIRST[i % FIRST.length]} ${LAST[(i * 7) % LAST.length]}`;
      const firstCall = stage === 'new' ? null : new Date(created.getTime() + (3 + r() * 90) * 60_000);
      const contacted = ['consulting', 'callback', 'almost', 'confirmed', 'refused'].includes(stage) ? firstCall : null;
      const confirmedAt =
        stage === 'confirmed' ? new Date(Math.min(now - 60_000, created.getTime() + r() * 3 * 24 * H)) : null;
      const closed = ['confirmed', 'refused', 'invalid'].includes(stage) ? (confirmedAt ?? firstCall) : null;
      const attempts = stage === 'no_answer' ? 1 + Math.floor(r() * 5) : stage === 'new' ? 0 : Math.floor(r() * 2);
      const reason =
        stage === 'refused'
          ? (['expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'expensive', 'other'] as const)[
              Math.floor(r() * 6)
            ]!
          : stage === 'invalid'
            ? r() < 0.7
              ? 'wrong_number'
              : 'duplicate'
            : null;

      // New leads 0–3 wait for the ROP to assign them; the rest are already worked by an operator.
      const op = ops[i % ops.length]!;
      const owner = stage === 'new' && i < 4 ? null : op;
      const [c] = await tx.q<{ id: string }>(
        `insert into public.customers (full_name, phone_e164, region, created_at) values ($1, $2, $3, $4) returning id`,
        [name, fakePhone(i), REGIONS[i % REGIONS.length], created],
      );
      const [l] = await tx.q<{ id: string }>(
        `insert into public.leads (customer_id, product_id, source_id, room_id, owner_id, stage, attempts, lost_reason, lost_note, note,
           created_at, stage_changed_at, first_call_at, contacted_at, confirmed_at, closed_at, updated_at, is_repeat)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $12, $17) returning id`,
        [
          c!.id,
          product,
          source,
          DEMO_ROOM,
          owner,
          stage,
          attempts,
          reason,
          reason === 'other' ? 'Eri ruxsat bermadi' : null,
          i % 4 === 0 ? NOTES[i % NOTES.length] : null,
          created,
          closed ?? firstCall ?? created,
          firstCall,
          contacted,
          confirmedAt,
          closed,
          i % 17 === 0,
        ],
      );
      const lead = l!.id;
      await tx.q(
        `insert into public.lead_events (lead_id, actor_id, kind, to_stage, created_at) values ($1, null, 'created', 'new', $2)`,
        [lead, created],
      );
      if (stage !== 'new') {
        await tx.q(
          `insert into public.lead_events (lead_id, actor_id, kind, from_stage, to_stage, note, created_at) values ($1, $2, $3, 'new', $4, $5, $6)`,
          [
            lead,
            op,
            stage === 'confirmed' ? 'order' : 'stage',
            stage,
            contacted && stage !== 'confirmed' ? 'Mahsulot haqida gaplashdik' : null,
            closed ?? firstCall,
          ],
        );
      }

      if (i % 3 === 0) {
        await tx.q(
          `insert into public.customer_profile (customer_id, for_whom, age, gender, problem, since, previous_product, chronic, allergy)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            c!.id,
            i % 2 ? 'O‘zi uchun' : 'Onasi uchun',
            30 + (i % 35),
            i % 2 ? 'ayol' : 'erkak',
            PROBLEMS[i % PROBLEMS.length],
            `${1 + (i % 5)} yil`,
            i % 4 ? null : 'Boshqa firma Omega',
            i % 9 ? null : 'yo‘q',
            i % 12 ? null : 'baliq',
          ],
        );
      }
      if (stage !== 'new' && i % 4 === 1) {
        await tx.q(
          `insert into public.lead_events (lead_id, actor_id, kind, note, created_at) values ($1, $2, 'note', $3, $4)`,
          [lead, op, NOTES2[i % NOTES2.length], new Date((firstCall ?? created).getTime() + 60_000)],
        );
      }
      if (stage !== 'new' && i % 11 === 1) {
        await tx.q(
          `insert into public.lead_events (lead_id, actor_id, kind, note, created_at, pinned_at, pinned_by) values ($1, $2, 'note', $3, $4, $4, $2)`,
          [
            lead,
            DEMO_USERS.rop,
            'Omega’ni ham qo‘shib taklif qiling, oldin olgan mijoz.',
            new Date((firstCall ?? created).getTime() + 120_000),
          ],
        );
      }

      // The next step of an open lead.
      let due: Date | null = null;
      let kind: 'call' | 'retry' | 'callback' | null = null;
      if (stage === 'new') [due, kind] = [created, 'call'];
      if (stage === 'no_answer') [due, kind] = [new Date(now + (r() * 30 - 6) * H), 'retry'];
      if (stage === 'consulting' || stage === 'callback' || stage === 'almost')
        [due, kind] = [new Date(now + (r() * 120 - 20) * H), 'callback'];
      if (due && kind) {
        await tx.q(
          `insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by, created_at) values ($1, $2, $3, $4, $4, $5)`,
          [lead, kind, due, owner, firstCall ?? created],
        );
      }
      if (stage === 'confirmed') {
        const qty = 1 + Math.floor(r() * 5);
        const [o] = await tx.q<{ id: string }>(
          `insert into public.orders (lead_id, total, address, delivery_date, created_by, confirmed_at, approval) values ($1, $2, $3, ($4::timestamptz at time zone 'Asia/Tashkent')::date + 2, $5, $4, 'ok') returning id`,
          [lead, PRICE[qty], `${REGIONS[i % REGIONS.length]}, demo ko‘chasi ${i}`, confirmedAt, op],
        );
        await tx.q(`insert into public.order_items (order_id, product_id, qty) values ($1, $2, $3)`, [
          o!.id,
          product,
          qty,
        ]);
      }
    }
    // B1: two synthetic couriers (fake names and phones).
    await tx.q(
      `insert into public.couriers (full_name, phone) values ('Demo kuryer Anvar', $1), ('Demo kuryer Rustam', $2)`,
      ['+998990000001', '+998990000002'],
    );
    // B1.2: today's list for the demo couriers (operator2's latest orders, so tests on operator's orders start clean).
    await tx.exec(`
      with picked as (
        select o.id, row_number() over (order by o.confirmed_at desc) as n
        from public.orders o join public.leads l on l.id = o.lead_id
        where o.status = 'confirmed' and l.owner_id = '${DEMO_USERS.operator2}'
        order by o.confirmed_at desc limit 7
      )
      update public.orders o set
        courier_id = (select id from public.couriers where full_name = case when p.n <= 4 then 'Demo kuryer Anvar' else 'Demo kuryer Rustam' end),
        delivery_date = (now() at time zone 'Asia/Tashkent')::date,
        handed_at = now() - interval '3 hours',
        delivery_state = case when p.n in (1, 5) then 'delivered' when p.n = 2 then 'returned' else 'with_courier' end,
        delivered_at = case when p.n in (1, 5) then now() - interval '1 hour' end,
        returned_at = case when p.n = 2 then now() - interval '2 hours' end,
        return_reason = case when p.n = 2 then 'not_home' end,
        delivery_version = case when p.n in (1, 2, 5) then 2 else 1 end
      from picked p where p.id = o.id`);
    // B1.3: real outcomes on older orders, so the buyout report has history (about 3 of 4 delivered,
    // the rest returned or canceled after a return). The operator's 6 first leads stay clean: db tests send them.
    await tx.exec(`
      with clean as (
        select l.id from public.leads l
        where l.owner_id = '${DEMO_USERS.operator}' and l.stage = 'confirmed'
        order by l.created_at limit 6
      ), older as (
        select o.id, o.confirmed_at, row_number() over (order by o.confirmed_at, o.id) as n
        from public.orders o join public.leads l on l.id = o.lead_id
        where o.status = 'confirmed' and o.delivery_state is null
          and l.owner_id in ('${DEMO_USERS.operator}', '${DEMO_USERS.operator2}')
          and l.id not in (select id from clean)
          and o.confirmed_at < now() - interval '2 days'
      )
      update public.orders o set
        courier_id = (select id from public.couriers where full_name = case when x.n % 3 = 0 then 'Demo kuryer Rustam' else 'Demo kuryer Anvar' end),
        delivery_date = (x.confirmed_at at time zone 'Asia/Tashkent')::date + 1,
        handed_at = x.confirmed_at + interval '20 hours',
        delivery_state = case when x.n % 8 = 3 then 'returned' when x.n % 8 = 6 then 'canceled' else 'delivered' end,
        delivered_at = case when x.n % 8 not in (3, 6) then x.confirmed_at + interval '28 hours' end,
        returned_at = case when x.n % 8 in (3, 6) then x.confirmed_at + interval '28 hours' end,
        return_reason = case when x.n % 8 = 3 then 'refused' when x.n % 8 = 6 then 'phone_off' end,
        delivery_version = case when x.n % 8 = 6 then 3 else 2 end
      from older x where x.id = o.id`);
    // B2.2: repeat buyers. Some later delivered orders go to a customer who already bought from the same
    // operator (no extra leads, so every other demo number stays); the customers left without a lead are removed.
    await tx.exec(`
      with d as (
        select l.id, l.customer_id, l.owner_id, row_number() over w as n, count(*) over (partition by l.owner_id) / 2 as half
        from public.orders o join public.leads l on l.id = o.lead_id
        where o.delivery_state = 'delivered' and o.confirmed_at < now() - interval '2 days'
        window w as (partition by l.owner_id order by o.delivered_at, o.id)
      )
      update public.leads l set customer_id = first.customer_id, is_repeat = true
      from d as later join d as first on first.owner_id = later.owner_id and first.n = later.n - later.half
      where later.n > later.half and later.n % 3 = 0 and l.id = later.id;
      delete from public.customers c where not exists (select 1 from public.leads where customer_id = c.id)`);
    // B2.1: delivered demo orders get their course end, like set_order_delivery does.
    await tx.exec(`
      update public.orders set course_end = app_private.course_end(id, (delivered_at at time zone 'Asia/Tashkent')::date)
      where delivery_state = 'delivered'`);
    // B2.4: what customers said 3 days after the delivery; some were not asked.
    await tx.exec(`
      insert into public.course_results (order_id, result, note, created_by, created_at)
      select id, case when n % 7 = 3 then 'complaint' when n % 7 in (1, 5) then 'not_yet' else 'helped' end,
        case when n % 7 = 3 then 'Namuna: quti ezilgan holda kelgan' end, created_by, delivered_at + interval '3 days'
      from (select id, created_by, delivered_at, row_number() over (order by delivered_at, id) as n from public.orders
        where delivery_state = 'delivered' and delivered_at < now() - interval '4 days') x
      where n % 6 <> 0`);
    // B4.1: made-up ad spend of the last 45 days, up to yesterday: Facebook and Instagram every day, Telegram now and then.
    await tx.q(
      `insert into public.ad_spend (source_id, day, amount, updated_by)
       select s.id, (now() at time zone 'Asia/Tashkent')::date - d, s.base + (d * 7919 % 5) * 10000, $4::uuid
         from (values ($1::uuid, 90000, 1), ($2::uuid, 70000, 1), ($3::uuid, 40000, 3)) s (id, base, every)
         cross join generate_series(1, 45) d
        where d % s.every = 0`,
      [DEMO_SOURCES.facebook, DEMO_SOURCES.instagram, DEMO_SOURCES.telegram, DEMO_USERS.admin],
    );
    // Demo: "assigned since" = first call (the trigger stamps the seeding moment).
    await tx.q(`update public.leads set assigned_at = coalesce(first_call_at, created_at) where owner_id is not null`);
    // A few personal tasks.
    await tx.q(
      `insert into public.tasks (kind, title, due_at, assignee_id, created_by) values
         ('other', 'Yangi narxlar ro‘yxatini o‘qib chiqish', now() + interval '3 hours', $1, $1),
         ('other', 'Haftalik hisobotni yuborish', now() + interval '2 days', $1, $1)`,
      [DEMO_USERS.operator],
    );
    await demoCard(tx, products, now);
    // The history row of an order names it, like change_stage does.
    await tx.exec(`
      update public.lead_events e set data = jsonb_build_object('order_id', o.id, 'total', o.total)
      from public.orders o where o.lead_id = e.lead_id and e.kind = 'order'`);
  });
  // Planner statistics, as autovacuum would gather on a real server. Without them the v_leads
  // join to orders checks every confirmed order per lead (seen after B1 widened orders).
  await driver.tx((tx) => tx.exec('analyze'));
}

/**
 * One card with everything on it: talk, "@", replies, a recorded call with its summary, two tasks, a second contact
 * and an earlier order. Fake people and phones; the same client as in the approved picture (docs/design/kartochka).
 */
async function demoCard(tx: Tx, products: string[], now: number) {
  // Tashkent is UTC+5 all year. No imports here: the build runs this file with plain Node.
  const at = (daysAgo: number, hm: string) =>
    new Date(`${new Date(now + (5 - daysAgo * 24) * 3600_000).toISOString().slice(0, 10)}T${hm}:00+05:00`);
  const { operator, operator2, rop } = DEMO_USERS;
  const women = products[1] ?? products[0]!;
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164, region, district, created_at)
     values ('Madina Karimova', '+998005550123', 'Qashqadaryo', 'Qarshi shahri', $1) returning id`,
    [at(27, '11:20')],
  );
  await tx.q(
    `insert into public.customer_contacts (customer_id, name, phone_e164, created_by, created_at)
     values ($1, 'Aziz, eri', '+998005550456', $2, $3)`,
    [c!.id, operator, at(18, '11:06')],
  );
  await tx.q(
    `insert into public.customer_profile (customer_id, for_whom, age, gender, problem, since)
     values ($1, 'O‘zi uchun', '38', 'ayol', 'Qon bosimi', '4 yil')`,
    [c!.id],
  );
  const lead = async (
    stage: 'callback' | 'confirmed',
    source: string,
    created: Date,
    changed: Date,
    repeat: boolean,
  ) => {
    const done = stage === 'confirmed' ? changed : null;
    const [l] = await tx.q<{ id: string }>(
      `insert into public.leads (customer_id, product_id, source_id, room_id, owner_id, assigned_at, stage, created_at,
         stage_changed_at, first_call_at, contacted_at, confirmed_at, closed_at, updated_at, is_repeat)
       values ($1, $2, $3, $4, $5, $6, $7, $6, $8, $8, $8, $9, $9, $8, $10) returning id`,
      [c!.id, women, source, DEMO_ROOM, operator, created, stage, changed, done, repeat],
    );
    return l!.id;
  };
  const event = async (
    id: string,
    when: Date,
    kind: string,
    e: { by?: string; from?: string; to?: string; note?: string; data?: unknown; reply?: number } = {},
  ) => {
    const [r] = await tx.q<{ id: number }>(
      `insert into public.lead_events (lead_id, actor_id, kind, from_stage, to_stage, note, data, reply_to, created_at)
       values ($1, $2, $3, $4, $5, $6, coalesce($7::jsonb, '{}'), $8, $9) returning id`,
      [id, e.by ?? null, kind, e.from ?? null, e.to ?? null, e.note ?? null, e.data ?? null, e.reply ?? null, when],
    );
    return r!.id;
  };

  // The earlier order, already delivered.
  const old = await lead('confirmed', DEMO_SOURCES.instagram, at(27, '11:20'), at(27, '12:05'), false);
  await event(old, at(27, '11:20'), 'created', { to: 'new' });
  await event(old, at(27, '12:05'), 'order', { by: operator, from: 'new', to: 'confirmed', data: { total: 800_000 } });
  const [o] = await tx.q<{ id: string }>(
    `insert into public.orders (lead_id, total, address, delivery_date, created_by, confirmed_at, approval, courier_id, handed_at,
       delivery_state, delivered_at, delivery_version)
     values ($1, 800000, 'Qashqadaryo, Qarshi shahri', ($3::timestamptz at time zone 'Asia/Tashkent')::date, $2, $3, 'ok',
       (select id from public.couriers where full_name = 'Demo kuryer Anvar'), $4, 'delivered', $5, 2) returning id`,
    [old, operator, at(27, '12:05'), at(26, '09:10'), at(26, '15:00')],
  );
  await tx.q('insert into public.order_items (order_id, product_id, qty, price) values ($1, $2, 2, 800000)', [
    o!.id,
    women,
  ]);
  await tx.q(
    `update public.orders set course_end = app_private.course_end(id, (delivered_at at time zone 'Asia/Tashkent')::date)
     where id = $1`,
    [o!.id],
  );

  // The open lead.
  const id = await lead('callback', DEMO_SOURCES.instagram, at(18, '02:29'), at(16, '15:34'), true);
  await event(id, at(18, '02:29'), 'created', { to: 'new' });
  await event(id, at(18, '09:14'), 'stage', { by: operator, from: 'new', to: 'consulting' });
  await event(id, at(18, '09:16'), 'note', {
    by: operator,
    note: 'Mahsulot haqida gaplashdik. Qon bosimi 4 yildan beri.',
  });
  await event(id, at(18, '11:05'), 'note', { by: operator2, note: 'Eri telefon qildi, narxini so‘radi.' });
  await tx.q(
    `insert into public.calls (call_id, lead_id, user_id, phone_e164, status, duration_sec, recording_url, started_at, summary)
     values ('demo-card-1', $1, $2, '+998005550123', 'answered', 760, 'https://example.com/demo-call.mp3', $3, $4)`,
    [
      id,
      operator,
      at(16, '15:20'),
      {
        rows: [
          ['Muammosi', 'Bosimi 4 yildan beri ko‘tariladi', 0],
          ['Javobi', 'Narxi qimmat tuyuldi, eri bilan maslahatlashadi', 220],
          ['Keyingi qadam', 'Kechqurun telefon qilish', 550],
        ],
      },
    ],
  );
  await event(id, at(16, '15:20'), 'call', {
    by: operator,
    data: {
      call_id: 'demo-card-1',
      direction: 'out',
      status: 'answered',
      duration: 760,
      recording_url: 'https://example.com/demo-call.mp3',
    },
  });
  await event(id, at(16, '15:34'), 'stage', { by: operator, from: 'consulting', to: 'callback' });
  // Like add_note: the mentioned people and the author of the answered note get it in "Chat".
  const said = async (
    when: Date,
    by: string,
    note: string,
    tags: { id: string; tag: string }[],
    reply?: { id: number; by: string },
  ) => {
    const n = await event(id, when, 'note', {
      by,
      note,
      reply: reply?.id,
      data: tags.length ? { mentions: tags } : {},
    });
    for (const user of [...tags.map((t) => t.id), ...(reply ? [reply.by] : [])])
      await tx.q('insert into public.note_mentions (event_id, user_id, lead_id, created_at) values ($1, $2, $3, $4)', [
        n,
        user,
        id,
        when,
      ]);
    return { id: n, by };
  };
  const asked = await said(at(1, '16:40'), rop, '@Dilnoza allergiyasi yozilmagan, so‘rab oling.', [
    { id: operator, tag: 'Dilnoza' },
  ]);
  const answer = await said(
    at(1, '16:52'),
    operator,
    'Xo‘p, bugun so‘rayman. @Kamola eri telefon qilsa, menga ulang.',
    [{ id: operator2, tag: 'Kamola' }],
    asked,
  );
  await said(at(1, '17:05'), operator2, 'Xo‘p, ulayman.', [], answer);
  await tx.q(
    `insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by, created_at) values
       ($1, 'callback', null, $4, $2, $2, $5),
       ($1, 'other', 'Allergiyasini so‘rab yozing', $6, $2, $3, $7)`,
    [id, operator, rop, at(1, '18:33'), at(16, '15:34'), at(0, '18:00'), at(1, '16:41')],
  );
}

/**
 * Older demo databases (seeded before rooms / ROP) get the ROP, the second operator, this month's plans
 * and a third of the operator's open leads for the second operator. Nothing is deleted. Fake data only.
 * Returns false when the demo already has a ROP.
 */
export async function topUpDemo(tx: Tx): Promise<boolean> {
  const [has] = await tx.q<{ n: number }>(`select count(*)::int as n from public.users where login = 'rop'`);
  if (has!.n > 0) return false;
  const [op] = await tx.q<{ n: number }>('select count(*)::int as n from public.users where id = $1', [
    DEMO_USERS.operator,
  ]);
  if (!op!.n) return false; // not our demo database
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);
  await tx.q(
    `insert into public.users (id, login, full_name, role, room_id) values
       ($1, 'operator2', 'Kamola Nazarova', 'operator', $3),
       ($2, 'rop', 'Bobur Aliyev', 'rop', $3)
     on conflict do nothing`,
    [DEMO_USERS.operator2, DEMO_USERS.rop, DEMO_ROOM],
  );
  await tx.q(`update public.users set room_id = $2 where id = $1 and room_id is null`, [
    DEMO_USERS.operator,
    DEMO_ROOM,
  ]);
  await tx.q(
    `insert into app_private.credentials (user_id, password_hash) values ($1, $3), ($2, $3) on conflict (user_id) do nothing`,
    [DEMO_USERS.operator2, DEMO_USERS.rop, hash],
  );
  await tx.q(
    `insert into public.plans (user_id, month, amount, set_by)
     select u, date_trunc('month', now() at time zone 'Asia/Tashkent')::date, a, $3
     from (values ($1::uuid, 30000000::bigint), ($2::uuid, 25000000::bigint)) v(u, a)
     on conflict do nothing`,
    [DEMO_USERS.operator, DEMO_USERS.operator2, DEMO_USERS.rop],
  );
  await tx.q(
    `with pick as (
       select id from (select id, row_number() over (order by created_at) as rn from public.leads where owner_id = $1) x where rn % 3 = 0
     ), l as (update public.leads set owner_id = $2 where id in (select id from pick) returning id)
     update public.tasks set assignee_id = $2 where lead_id in (select id from l) and done_at is null and canceled_at is null`,
    [DEMO_USERS.operator, DEMO_USERS.operator2],
  );
  return true;
}
