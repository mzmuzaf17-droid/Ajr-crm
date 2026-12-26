'use server';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { PRICE_FORMATS, PRICE_QTY } from '@/features/leads/prices';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';

const PAGES = ['/sozlamalar'];

const userSchema = z.object({
  id: z.uuid().optional(),
  login: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, 'Login: 3–32 ta lotin harf, raqam, . _ -'),
  full_name: z.string().trim().min(2, 'Ismni yozing').max(100),
  role: z.enum(['operator', 'rop', 'admin', 'logistics']),
  room_id: z.uuid().or(z.literal('')).optional(),
  is_active: z.boolean(),
  password: z.string().max(200).optional(),
});

export async function saveUser(input: z.input<typeof userSchema>) {
  const me = await requireMe(['admin']);
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { password, ...rest } = parsed.data;
  // The logistics serves every room.
  const u = rest.role === 'logistics' ? { ...rest, room_id: '' } : rest;
  if (password && password.length < 8) return { ok: false as const, error: 'Parol kamida 8 belgi bo‘lsin' };
  const hash = password ? await bcrypt.hash(password, 10) : null;
  return run(() => db(me, (tx) => tx.q('select public.admin_save_user($1, $2)', [u, hash])), PAGES);
}

const productSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Nomini yozing').max(100),
  price: z.coerce.number().int().min(0),
  is_active: z.boolean(),
  sort: z.coerce.number().int().min(0).max(1000),
  /** B2.1: "1 dona necha kun" */
  course_days: z.coerce
    .number()
    .int('Kun soni butun bo‘lsin')
    .min(1, '1 dona necha kunga yetishini yozing (1–365)')
    .max(365, '1 dona necha kunga yetishini yozing (1–365)')
    .optional(),
});

export async function saveProduct(input: z.input<typeof productSchema>) {
  const me = await requireMe(['admin']);
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_product($1)', [parsed.data])), PAGES);
}

const ageText = z
  .string()
  .trim()
  .regex(/^\d{0,3}$/, 'Yoshni raqam bilan yozing');
const cautionText = z.string().trim().max(300, 'Har qoida 300 belgidan oshmasin');
const cautionSchema = z.object({
  product_id: z.uuid(),
  pregnancy: cautionText,
  chronic: cautionText,
  allergy: cautionText,
  min_age: ageText,
  max_age: ageText,
  age_note: cautionText,
});

/** B3.1: caution rules of one product (all empty — the rule is removed). */
export async function saveProductCaution(input: z.input<typeof cautionSchema>) {
  const me = await requireMe(['admin']);
  const parsed = cautionSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_product_caution($1)', [parsed.data])), PAGES);
}

const claimSchema = z.object({
  id: z.uuid().optional(),
  phrase: z.string().trim().min(2, 'So‘z yoki ibora 2–60 belgi bo‘lsin').max(60, 'So‘z yoki ibora 2–60 belgi bo‘lsin'),
  hint: z.string().trim().max(200, 'Maslahat 200 belgidan oshmasin'),
  exceptions: z.string().trim().max(300, 'Istisnolar 300 belgidan oshmasin'),
});

/** B3.2: one forbidden promise. */
export async function saveClaimRule(input: z.input<typeof claimSchema>) {
  const me = await requireMe(['admin']);
  const parsed = claimSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_claim_rule($1)', [parsed.data])), PAGES);
}

export async function deleteClaimRule(id: string) {
  const me = await requireMe(['admin']);
  const rule = z.uuid().parse(id);
  return run(() => db(me, (tx) => tx.q('select public.admin_delete_claim_rule($1)', [rule])), PAGES);
}

const objectionSchema = z.object({
  id: z.uuid().optional(),
  product_id: z.uuid().or(z.literal('')),
  question: z.string().trim().min(1, 'E’tirozni yozing').max(200, 'E’tiroz 200 belgidan oshmasin'),
  answer: z.string().trim().min(1, 'Javobni yozing').max(1000, 'Javob 1000 belgidan oshmasin'),
  sort: z
    .string()
    .trim()
    .regex(/^\d{0,4}$/, 'Tartib raqami 0–1000 bo‘lsin'),
});

/** B3.3: one objection and its answer (product_id '' — for every product). */
export async function saveObjection(input: z.input<typeof objectionSchema>) {
  const me = await requireMe(['admin']);
  const parsed = objectionSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_objection($1)', [parsed.data])), PAGES);
}

export async function deleteObjection(id: string) {
  const me = await requireMe(['admin']);
  const objection = z.uuid().parse(id);
  return run(() => db(me, (tx) => tx.q('select public.admin_delete_objection($1)', [objection])), PAGES);
}

const sourceSchema = z.object({
  name: z.string().trim().min(1, 'Nomini yozing').max(100),
  kind: z.enum(['website', 'facebook', 'instagram', 'telegram', 'other']),
  /** 18.4: the room this ad brings leads to; '' — the first active room */
  room_id: z.uuid().or(z.literal('')).optional(),
});

/** New webhook source: the token is shown once; only its hash is stored. */
export async function createSource(input: z.input<typeof sourceSchema>) {
  const me = await requireMe(['admin']);
  const parsed = sourceSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const key = `${parsed.data.kind}-${randomBytes(12).toString('hex')}`;
  const token = randomBytes(24).toString('base64url');
  const hash = createHash('sha256').update(token).digest('hex');
  return run(async () => {
    await db(me, (tx) => tx.q('select public.admin_save_source($1, $2, $3)', [parsed.data, key, hash]));
    return { key, token };
  }, PAGES);
}

export async function setSourceRoom(id: string, name: string, roomId: string) {
  const me = await requireMe(['admin']);
  const sid = z.uuid().parse(id);
  const n = z.string().trim().min(1).max(100).parse(name);
  const room = z.uuid().or(z.literal('')).parse(roomId);
  return run(
    () => db(me, (tx) => tx.q('select public.admin_save_source($1)', [{ id: sid, name: n, room_id: room }])),
    PAGES,
  );
}

export async function updateSource(id: string, name: string, isActive: boolean, newToken: boolean) {
  const me = await requireMe(['admin']);
  const sid = z.uuid().parse(id);
  const n = z.string().trim().min(1).max(100).parse(name);
  const token = newToken ? randomBytes(24).toString('base64url') : null;
  const hash = token ? createHash('sha256').update(token).digest('hex') : null;
  return run(async () => {
    await db(me, (tx) =>
      tx.q('select public.admin_save_source($1, null, $2)', [{ id: sid, name: n, is_active: isActive }, hash]),
    );
    return { token };
  }, PAGES);
}

const SETTINGS = ['pay_percent', 'bonus_step', 'bonus_amount', 'max_attempts'] as const;

export async function saveSetting(key: (typeof SETTINGS)[number], value: number) {
  const me = await requireMe(['admin']);
  const k = z.enum(SETTINGS).parse(key);
  const v = z.number().positive().parse(value);
  return run(
    () => db(me, (tx) => tx.q('select public.admin_set_setting($1, $2::jsonb)', [k, JSON.stringify(v)])),
    [...PAGES, '/'],
  );
}

const roomSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Xona nomini yozing').max(60),
  is_active: z.boolean().optional(),
});

export async function saveRoom(input: z.input<typeof roomSchema>) {
  const me = await requireMe(['admin']);
  const parsed = roomSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_room($1)', [parsed.data])), [...PAGES, '/xona']);
}

export async function setExtension(userId: string, ext: string) {
  const me = await requireMe(['admin']);
  const u = z.uuid().parse(userId);
  const e = z.string().trim().max(8).parse(ext);
  return run(() => db(me, (tx) => tx.q('select public.admin_set_extension($1, $2)', [u, e])), PAGES);
}

const telephonySchema = z.object({
  scheme: z.enum(['sip', 'tel', 'callto']),
  format: z.enum(['plus', '998', 'local9', 'local0']),
});

/** Dial-link format; with newToken a fresh webhook token is shown once (only its hash is kept). */
export async function saveTelephony(input: z.input<typeof telephonySchema>, newToken: boolean) {
  const me = await requireMe(['admin']);
  const parsed = telephonySchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: 'Telefoniya sozlamasi noto‘g‘ri' };
  const token = newToken ? randomBytes(24).toString('base64url') : null;
  const hash = token ? createHash('sha256').update(token).digest('hex') : null;
  return run(async () => {
    await db(me, (tx) => tx.q('select public.admin_set_telephony($1, $2)', [parsed.data, hash]));
    return { token };
  }, [...PAGES, '/lidlar']);
}

const FILL = 'Narxlar jadvalida hamma katakni to‘ldiring';
const sum = z.number(FILL).int(FILL).positive(FILL);
/** B2.3: the three price tables; the database checks the sums against each other. */
const pricesSchema = z.record(
  z.enum(PRICE_FORMATS),
  z.object({ totals: z.array(sum).length(PRICE_QTY.length), above: sum }),
);

const batchSchema = z.object({
  rooms: z.array(roomSchema.required({ id: true })).max(50),
  products: z.array(productSchema.required({ id: true })).max(200),
  settings: z.partialRecord(z.enum(SETTINGS), z.number().positive()),
  telephony: telephonySchema.optional(),
  prices: pricesSchema.optional(),
});

/** One "Saqlash" for the settings page: every edited row in one transaction (all or nothing). */
export async function saveSettingsBatch(input: z.input<typeof batchSchema>) {
  const me = await requireMe(['admin']);
  const parsed = batchSchema.safeParse(input);
  if (!parsed.success) {
    const i = parsed.error.issues[0]!;
    return {
      ok: false as const,
      error: i.code === 'too_small' && i.path.includes('name') ? 'Nomi bo‘sh bo‘lmasin' : i.message,
    };
  }
  const b = parsed.data;
  return run(
    () =>
      db(me, async (tx) => {
        for (const r of b.rooms) await tx.q('select public.admin_save_room($1)', [r]);
        for (const p of b.products) await tx.q('select public.admin_save_product($1)', [p]);
        for (const [k, v] of Object.entries(b.settings))
          await tx.q('select public.admin_set_setting($1, $2::jsonb)', [k, JSON.stringify(v)]);
        if (b.prices) await tx.q('select public.admin_set_prices($1)', [b.prices]);
        if (b.telephony) await tx.q('select public.admin_set_telephony($1, null)', [b.telephony]);
      }),
    [...PAGES, '/', '/xona', '/lidlar', '/profil'],
  );
}

const courierSchema = z.object({
  id: z.uuid().optional(),
  full_name: z.string().trim().min(1, 'Kuryer ismini yozing').max(80),
  phone: z.string().trim().min(9, 'Telefon raqamini yozing').max(30),
  is_active: z.boolean(),
});

/** B1: the company's own couriers (admin list). */
export async function saveCourier(input: z.input<typeof courierSchema>) {
  const me = await requireMe(['admin']);
  const parsed = courierSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_courier($1)', [parsed.data])), PAGES);
}

const scriptSchema = z.object({
  id: z.uuid().optional(),
  title: z.string().trim().min(1, 'Kasallik nomini yozing').max(60, 'Kasallik nomi 60 belgidan oshmasin'),
  greeting: z.string().trim().max(1000, 'Salomlashish 1000 belgidan oshmasin'),
  questions: z.array(z.string().trim().max(200, 'Savol 200 belgidan oshmasin')).max(10, 'Ko‘pi bilan 10 ta savol'),
  explain: z.string().trim().max(1000, 'Tushuntirish 1000 belgidan oshmasin'),
  objection: z.string().trim().max(1000, '«Qimmat» javobi 1000 belgidan oshmasin'),
});

/** U31: what operators say, by ailment ("Kasallik skriptlari" on the client card). */
export async function saveScript(input: z.input<typeof scriptSchema>) {
  const me = await requireMe(['admin']);
  const parsed = scriptSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_script($1)', [parsed.data])), PAGES);
}

export async function deleteScript(id: string) {
  const me = await requireMe(['admin']);
  const script = z.uuid().parse(id);
  return run(() => db(me, (tx) => tx.q('select public.admin_delete_script($1)', [script])), PAGES);
}
