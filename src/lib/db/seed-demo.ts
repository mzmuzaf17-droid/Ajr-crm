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
  courier: '00000000-0000-4000-8000-000000000022',
  accountant: '00000000-0000-4000-8000-000000000023',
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
         ($6, 'logistika', 'Sardor Logist', 'logistics', null),
         ($7, 'kuryer', 'Jasur Kuryer', 'courier', null),
         ($8, 'buxgalter', 'Nodira Buxgalter', 'accountant', null)`,
      [
        DEMO_USERS.admin,
        DEMO_USERS.operator,
        DEMO_USERS.operator2,
        DEMO_USERS.rop,
        DEMO_ROOM,
        DEMO_USERS.logistics,
        DEMO_USERS.courier,
        DEMO_USERS.accountant,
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
                ? 'refused'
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
          `insert into public.customer_profile (customer_id, for_whom, age, gender, problem, since, previous_product)
           values ($1, $2, $3, $4, $5, $6, $7)`,
          [
            c!.id,
            i % 2 ? 'O‘zi uchun' : 'Onasi uchun',
            30 + (i % 35),
            i % 2 ? 'ayol' : 'erkak',
            PROBLEMS[i % PROBLEMS.length],
            `${1 + (i % 5)} yil`,
            i % 4 ? null : 'Boshqa firma Omega',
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
          `insert into public.orders (lead_id, total, address, delivery_date, created_by, confirmed_at) values ($1, $2, $3, ($4::timestamptz at time zone 'Asia/Tashkent')::date + 2, $5, $4) returning id`,
          [lead, PRICE[qty], `${REGIONS[i % REGIONS.length]}, demo ko‘chasi ${i}`, confirmedAt, op],
        );
        await tx.q(`insert into public.order_items (order_id, product_id, qty) values ($1, $2, $3)`, [
          o!.id,
          product,
          qty,
        ]);
      }
    }
    // Demo order path by age: 1+ day approved (ROP), 2+ days with the courier, 4+ days closed (every 7th refused).
    await tx.q(
      `update public.orders set status = 'approved', approved_at = confirmed_at + interval '2 hours', approved_by = $1
       where status = 'confirmed' and confirmed_at < now() - interval '1 day'`,
      [DEMO_USERS.rop],
    );
    await tx.q(
      `update public.orders set status = 'handed', courier_id = $1, handed_at = confirmed_at + interval '1 day', handed_by = $2
       where status = 'approved' and confirmed_at < now() - interval '2 days'`,
      [DEMO_USERS.courier, DEMO_USERS.logistics],
    );
    await tx.q(
      `update public.orders set closed_at = confirmed_at + interval '3 days', closed_by = $1,
         status = case when extract(epoch from confirmed_at)::bigint % 7 = 0 then 'refused' else 'success' end::public.order_status,
         refuse_reason = case when extract(epoch from confirmed_at)::bigint % 7 = 0 then 'Mijoz uyda bo‘lmadi' end
       where status = 'handed' and confirmed_at < now() - interval '4 days'`,
      [DEMO_USERS.logistics],
    );
    await tx.q(
      `update public.leads l set stage = o.status::text::public.lead_stage, closed_at = o.closed_at, stage_changed_at = o.closed_at,
         lost_reason = case when o.status::text = 'refused' then 'other'::public.lost_reason end, lost_note = o.refuse_reason
       from public.orders o where o.lead_id = l.id and o.status::text in ('success', 'refused')`,
    );
    // Demo: "assigned since" = first call (the trigger stamps the seeding moment).
    await tx.q(`update public.leads set assigned_at = coalesce(first_call_at, created_at) where owner_id is not null`);
    // The refusal reason's list entry (change_stage sets it for real leads).
    await tx.q(
      `update public.leads l set loss_reason_id = r.id from public.loss_reasons r where r.code = l.lost_reason and l.loss_reason_id is null`,
    );
    // A few personal tasks.
    await tx.q(
      `insert into public.tasks (kind, title, due_at, assignee_id, created_by) values
         ('other', 'Yangi narxlar ro‘yxatini o‘qib chiqish', now() + interval '3 hours', $1, $1),
         ('other', 'Haftalik hisobotni yuborish', now() + interval '2 days', $1, $1)`,
      [DEMO_USERS.operator],
    );
  });
  // Real Postgres collects table statistics itself; without them PGlite picks slow plans for the RLS views.
  await driver.tx((tx) => tx.exec('analyze'));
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
