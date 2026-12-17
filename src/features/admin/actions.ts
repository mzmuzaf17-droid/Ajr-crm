'use server';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { isCustomStage, STAGES } from '@/lib/labels';

const PAGES = ['/sozlamalar'];

const userSchema = z.object({
  id: z.uuid().optional(),
  login: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9._-]{3,32}$/, 'Login: 3–32 ta lotin harf, raqam, . _ -'),
  full_name: z.string().trim().min(2, 'Ismni yozing').max(100),
  role: z.enum(['operator', 'rop', 'admin', 'logistics', 'courier', 'accountant']),
  room_id: z.uuid().or(z.literal('')).optional(),
  is_active: z.boolean(),
  password: z.string().max(200).optional(),
});

export async function saveUser(input: z.input<typeof userSchema>) {
  const me = await requireMe(['admin']);
  const parsed = userSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { password, ...u } = parsed.data;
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
});

export async function saveProduct(input: z.input<typeof productSchema>) {
  const me = await requireMe(['admin']);
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_product($1)', [parsed.data])), PAGES);
}

const stageSchema = z.object({
  code: z.string().max(20),
  name: z.string().trim().min(1, 'Bosqich nomi bo‘sh bo‘lmasin').max(60),
  sort: z.coerce.number().int().min(0).max(1000),
});

const reasonSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Sabab nomini yozing').max(60),
  sort: z.coerce.number().int().min(0).max(1000),
  is_active: z.boolean(),
});

export async function saveLossReason(input: z.input<typeof reasonSchema>) {
  const me = await requireMe(['admin']);
  const parsed = reasonSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_loss_reason($1)', [parsed.data])), PAGES);
}

const sourceSchema = z.object({
  name: z.string().trim().min(1, 'Nomini yozing').max(100),
  kind: z.enum(['website', 'facebook', 'instagram', 'telegram', 'other']),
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

const SETTINGS = [
  'pay_percent',
  'bonus_step',
  'bonus_amount',
  'max_attempts',
  'sla_response_minutes',
  'sla_callback_days',
] as const;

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
  assign_mode: z.enum(['manual', 'round_robin', 'least_open']).optional(),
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

export async function setTelegram(userId: string, chat: string) {
  const me = await requireMe(['admin']);
  const u = z.uuid().parse(userId);
  const c = z.string().trim().max(21).parse(chat);
  return run(() => db(me, (tx) => tx.q('select public.admin_set_telegram($1, $2)', [u, c])), PAGES);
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

const batchSchema = z.object({
  rooms: z.array(roomSchema.required({ id: true })).max(50),
  products: z.array(productSchema.required({ id: true })).max(200),
  stages: z.array(stageSchema).max(20).default([]),
  reasons: z
    .array(reasonSchema.required({ id: true }))
    .max(100)
    .default([]),
  settings: z.partialRecord(z.enum(SETTINGS), z.number().positive()),
  telephony: telephonySchema.optional(),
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
        for (const s of b.stages) await tx.q('select public.admin_save_stage($1)', [s]);
        for (const r of b.reasons) await tx.q('select public.admin_save_loss_reason($1)', [r]);
        for (const [k, v] of Object.entries(b.settings))
          await tx.q('select public.admin_set_setting($1, $2::jsonb)', [k, JSON.stringify(v)]);
        if (b.telephony) await tx.q('select public.admin_set_telephony($1, null)', [b.telephony]);
      }),
    [...PAGES, '/', '/xona', '/lidlar', '/profil'],
  );
}

/** Role rights (backend step 8): take export / import / reports away from a role, or give it back. */
export async function setPerm(role: string, perm: string, allowed: boolean) {
  const me = await requireMe(['admin']);
  const r = z.enum(['rop', 'accountant']).parse(role);
  const p = z.enum(['export', 'import', 'reports']).parse(perm);
  return run(
    () => db(me, (tx) => tx.q('select public.admin_set_perm($1, $2, $3)', [r, p, z.boolean().parse(allowed)])),
    [...PAGES, '/', '/lidlar', '/hisobot'],
  );
}

const webhookSchema = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1, 'Nomini yozing').max(60),
  url: z
    .string()
    .trim()
    .regex(/^https:\/\/\S{4,500}$/, 'Manzil https:// bilan boshlansin'),
  events: z.array(z.enum(['lead.created', 'lead.stage_changed'])).min(1, 'Kamida bitta hodisani tanlang'),
  is_active: z.boolean().optional(),
});

/** Outgoing webhook (backend step 9). A new one (or newSecret) gets a signing key, shown once. */
export async function saveWebhook(input: z.input<typeof webhookSchema>, newSecret: boolean) {
  const me = await requireMe(['admin']);
  const parsed = webhookSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const secret = newSecret || !parsed.data.id ? randomBytes(24).toString('base64url') : null;
  return run(async () => {
    await db(me, (tx) => tx.q('select public.admin_save_webhook($1, $2)', [parsed.data, secret]));
    return { secret };
  }, PAGES);
}

const ruleSchema = z.object({
  id: z.uuid().optional(),
  to_stage: z
    .string()
    .refine((v) => (STAGES as string[]).includes(v) || isCustomStage(v))
    .optional(),
  task_kind: z.enum(['call', 'retry', 'callback', 'other']).optional(),
  due_hours: z.number().int().min(0, 'Soat 0 dan 720 gacha').max(720, 'Soat 0 dan 720 gacha').optional(),
  title: z.string().trim().max(120).optional(),
  is_active: z.boolean().optional(),
});

/** "Etapga yetganda vazifa" rule: create, or turn on / off by id. */
export async function saveRule(input: z.input<typeof ruleSchema>) {
  const me = await requireMe(['admin']);
  const parsed = ruleSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_rule($1)', [parsed.data])), PAGES);
}

/** REST API key (backend step 11) acting as one user; the key is shown once, only its hash is kept. */
export async function createApiKey(userId: string, name: string) {
  const me = await requireMe(['admin']);
  const u = z.uuid().parse(userId);
  const n = z.string().trim().min(1, 'Kalit nomini yozing').max(60).safeParse(name);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  const key = `ajr_${randomBytes(24).toString('base64url')}`;
  const hash = createHash('sha256').update(key).digest('hex');
  return run(async () => {
    await db(me, (tx) => tx.q('select public.admin_create_api_key($1, $2, $3)', [u, n.data, hash]));
    return { key };
  }, PAGES);
}

export async function revokeApiKey(id: string) {
  const me = await requireMe(['admin']);
  const k = z.uuid().parse(id);
  return run(() => db(me, (tx) => tx.q('select public.admin_revoke_api_key($1)', [k])), PAGES);
}

/** B2: a new open funnel stage, placed before "Buyurtma" (admin_add_stage). */
export async function addStage(name: string) {
  const me = await requireMe(['admin']);
  const n = z.string().trim().min(1, 'Bosqich nomini yozing').max(60).safeParse(name);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_add_stage($1)', [n.data])), [...PAGES, '/', '/lidlar']);
}

export async function setStageActive(code: string, active: boolean) {
  const me = await requireMe(['admin']);
  const c = z
    .string()
    .regex(/^s_[a-z0-9]{6}$/)
    .parse(code);
  return run(
    () => db(me, (tx) => tx.q('select public.admin_set_stage_active($1, $2)', [c, z.boolean().parse(active)])),
    [...PAGES, '/', '/lidlar'],
  );
}

const fieldSchema = z.object({
  id: z.uuid().optional(),
  code: z.string().trim().max(31).optional(),
  label: z.string().trim().min(1, 'Maydon nomini yozing').max(60),
  kind: z.enum(['text', 'number', 'date', 'select']),
  options: z.array(z.string().trim().max(60)).max(50).default([]),
  is_secret: z.boolean().optional(),
  is_active: z.boolean().optional(),
});

/** Extra lead field (backend step 7): create, or edit / turn off by id (admin_save_field). */
export async function saveField(input: z.input<typeof fieldSchema>) {
  const me = await requireMe(['admin']);
  const parsed = fieldSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.admin_save_field($1)', [parsed.data])), [...PAGES, '/lidlar']);
}
