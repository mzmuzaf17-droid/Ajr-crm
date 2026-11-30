'use server';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { headers } from 'next/headers';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireAdminAal2 } from '@/lib/auth';

const uuid = z.uuid();
const paths = ['/sozlamalar'];

function tempPassword(): string {
  // 12 chars, no look-alike characters.
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

const profileSchema = z.object({
  id: uuid.nullable(),
  full_name: z.string().trim().min(2).max(120),
  phone: z.string().min(9).max(40),
  role: z.enum(['operator', 'manager', 'director', 'admin']),
  room_id: uuid.nullable(),
  shift: z.enum(['morning', 'evening']).nullable(),
  is_active: z.boolean(),
});

/** Creates or updates a staff member. A new one gets a temporary password, shown once (AC-01). */
export async function saveProfile(input: z.input<typeof profileSchema>) {
  const me = await requireAdminAal2();
  const v = profileSchema.parse(input);
  return run(async () => {
    const password = v.id ? null : tempPassword();
    const hash = password ? await bcrypt.hash(password, 10) : null;
    const [r] = await db(me, (tx) =>
      tx.q<{ id: string }>('select public.admin_save_profile($1, $2, $3, $4, $5, $6, $7, $8) as id', [
        v.id,
        v.full_name,
        v.phone,
        v.role,
        v.room_id,
        v.shift,
        v.is_active,
        hash,
      ]),
    );
    return { id: r!.id, password };
  }, paths);
}

export async function resetPassword(profileId: string) {
  const me = await requireAdminAal2();
  const id = uuid.parse(profileId);
  return run(async () => {
    const password = tempPassword();
    const hash = await bcrypt.hash(password, 10);
    await db(me, async (tx) => {
      const [p] = await tx.q<{ full_name: string; phone_e164: string; role: string; room_id: string | null; shift: string | null; is_active: boolean }>(
        'select full_name, phone_e164, role::text, room_id, shift::text, is_active from public.profiles where id = $1',
        [id],
      );
      await tx.q('select public.admin_save_profile($1, $2, $3, $4, $5, $6, $7, $8)', [id, p!.full_name, p!.phone_e164, p!.role, p!.room_id, p!.shift, p!.is_active, hash]);
    });
    return { password };
  }, paths);
}

export async function saveRoom(input: { id: string | null; name: string; manager_id: string | null; is_pilot: boolean; is_active: boolean }) {
  const me = await requireAdminAal2();
  const v = z.object({ id: uuid.nullable(), name: z.string().trim().min(1).max(80), manager_id: uuid.nullable(), is_pilot: z.boolean(), is_active: z.boolean() }).parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_save_room($1, $2, $3, $4, $5)', [v.id, v.name, v.manager_id, v.is_pilot, v.is_active])), paths);
}

/** New webhook source: URL key and token are random; the token is shown once and stored only as a hash (AC-61). */
export async function createSource(input: { name: string; kind: 'tilda' | 'form_webhook'; room_id: string | null }) {
  const me = await requireAdminAal2();
  const v = z.object({ name: z.string().trim().min(1).max(120), kind: z.enum(['tilda', 'form_webhook']), room_id: uuid.nullable() }).parse(input);
  return run(async () => {
    const key = randomBytes(18).toString('base64url');
    const token = randomBytes(24).toString('base64url');
    const hash = createHash('sha256').update(token).digest('hex');
    await db(me, (tx) => tx.q('select public.admin_create_source($1, $2, $3, $4, $5)', [v.name, v.kind, v.room_id, key, hash]));
    const h = await headers();
    const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('host')}`;
    return { url: `${origin}/api/inbound/${key}`, token };
  }, paths);
}

export async function updateSource(input: { id: string; room_id: string | null; is_active: boolean }) {
  const me = await requireAdminAal2();
  const v = z.object({ id: uuid, room_id: uuid.nullable(), is_active: z.boolean() }).parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_update_source($1, $2, $3)', [v.id, v.room_id, v.is_active])), paths);
}

const money = z.number().int().min(0).max(1_000_000_000);
export async function saveProduct(input: {
  id: string | null;
  name: string;
  color: string;
  list_price: number;
  price_lead: number;
  price_standard: number;
  price_base: number;
  min_price: number;
  sort: number;
  is_active: boolean;
}) {
  const me = await requireAdminAal2();
  const v = z
    .object({
      id: uuid.nullable(),
      name: z.string().trim().min(1).max(80),
      color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      list_price: money,
      price_lead: money,
      price_standard: money,
      price_base: money,
      min_price: money,
      sort: z.number().int(),
      is_active: z.boolean(),
    })
    .parse(input);
  return run(
    () =>
      db(me, (tx) =>
        tx.q('select public.admin_save_product($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)', [
          v.id,
          v.name,
          v.color,
          v.list_price,
          v.price_lead,
          v.price_standard,
          v.price_base,
          v.min_price,
          v.sort,
          v.is_active,
        ]),
      ),
    paths,
  );
}

export async function saveReason(input: { id: string | null; name: string; requires_note: boolean; sort: number; is_active: boolean }) {
  const me = await requireAdminAal2();
  const v = z.object({ id: uuid.nullable(), name: z.string().trim().min(1).max(120), requires_note: z.boolean(), sort: z.number().int(), is_active: z.boolean() }).parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_save_reason($1, $2, $3, $4, $5)', [v.id, v.name, v.requires_note, v.sort, v.is_active])), paths);
}

export async function saveSetting(key: string, value: unknown) {
  const me = await requireAdminAal2();
  const k = z.enum(['no_answer_schedule', 'no_answer_max_days', 'shifts', 'callback_overdue_days', 'ord_pattern']).parse(key);
  if (k === 'ord_pattern') {
    try {
      new RegExp(String(value));
    } catch {
      return { ok: false as const, error: 'Andoza (regex) noto‘g‘ri' };
    }
  }
  return run(() => db(me, (tx) => tx.q('select public.admin_set_setting($1, $2)', [k, JSON.stringify(value)])), paths);
}

/** Lead tags (S18, AC-105): the admin keeps the list. */
export async function saveTag(input: { id: string | null; name: string; color: string; is_active: boolean }) {
  const me = await requireAdminAal2();
  const v = z
    .object({ id: uuid.nullable(), name: z.string().trim().min(1).max(40), color: z.string().regex(/^#[0-9a-fA-F]{6}$/), is_active: z.boolean() })
    .parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_save_tag($1, $2, $3, $4)', [v.id, v.name, v.color, v.is_active])), paths);
}

/** Monthly plan per operator (S21, AC-130): confirmed orders and money. */
export async function setPlan(input: { profileId: string; month: string; orders: number; sum: number }) {
  const me = await requireAdminAal2();
  const v = z
    .object({
      profileId: uuid,
      month: z.string().regex(/^\d{4}-\d{2}-01$/),
      orders: z.number().int().min(0).max(100_000),
      sum: z.number().int().min(0).max(100_000_000_000),
    })
    .parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_set_plan($1, $2::date, $3, $4)', [v.profileId, v.month, v.orders, v.sum])), paths);
}

/** Call script step (S22, AC-140). */
export async function saveScriptStep(input: { id: string | null; title: string; body: string; sort: number; is_active: boolean }) {
  const me = await requireAdminAal2();
  const v = z
    .object({ id: uuid.nullable(), title: z.string().trim().min(1).max(120), body: z.string().max(2000), sort: z.number().int(), is_active: z.boolean() })
    .parse(input);
  return run(() => db(me, (tx) => tx.q('select public.admin_save_script_step($1, $2, $3, $4, $5)', [v.id, v.title, v.body, v.sort, v.is_active])), paths);
}
