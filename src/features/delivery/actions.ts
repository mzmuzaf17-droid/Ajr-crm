'use server';
import { z } from 'zod';
import { orderSchema } from '@/features/leads/schemas';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { STAFF_ROLES } from '@/lib/labels';
import { FIX_REASONS, RETURN_REASONS } from './rules';

const PAGES = ['/', '/vazifalar', '/tasdiqlash', '/zakazlar', '/kuryerlar'];
const note = z
  .string()
  .trim()
  .max(300, 'Izoh 300 belgidan oshmasin')
  .optional()
  .or(z.literal('').transform(() => undefined));
const version = z.number().int().nonnegative();

const reviewSchema = z.object({
  order: z.uuid(),
  ok: z.boolean(),
  expected_version: version,
  reason: z.enum(FIX_REASONS).optional(),
  note,
});

/** The ROP confirms the order or gives it back (B1.4). The rules are in public.review_order. */
export async function reviewOrder(input: z.input<typeof reviewSchema>) {
  const me = await requireMe(['rop', 'admin']);
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { order, ok, ...payload } = parsed.data;
  return run(async () => {
    await db(me, (tx) => tx.q('select public.review_order($1, $2, $3)', [order, ok, payload]));
  }, PAGES);
}

const fixSchema = orderSchema.extend({ order: z.uuid(), expected_version: version });

/** The corrected order goes to the ROP again; after an Atkaz an unchanged one goes to the logistics. */
export async function updateOrder(input: z.input<typeof fixSchema>) {
  const me = await requireMe();
  const parsed = fixSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { order, ...payload } = parsed.data;
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { approval: string } }>('select public.update_order($1, $2) as r', [order, payload]),
    );
    return r!.r;
  }, PAGES);
}

const moveSchema = z.object({
  order: z.uuid(),
  state: z.enum(['with_courier', 'delivered', 'returned', 'canceled', 'undo']),
  expected_version: version,
  courier_id: z.uuid().optional(),
  delivery_date: z.iso.date().optional(),
  reason: z.enum(RETURN_REASONS).optional(),
  /** a part of the order: pieces of each product and the money taken */
  items: z
    .array(z.object({ product_id: z.uuid(), qty: z.number().int().min(0).max(1000) }))
    .max(100)
    .optional(),
  taken_total: z.number().int().positive('Olingan pulni yozing').max(100_000_000_000).optional(),
  note,
});

/** One step of the logistics, or a cancel / taking an Uspeshka back. The rules are in public.set_order_delivery. */
export async function setOrderDelivery(input: z.input<typeof moveSchema>) {
  const me = await requireMe(STAFF_ROLES);
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { order, state, ...payload } = parsed.data;
  return run(async () => {
    await db(me, (tx) => tx.q('select public.set_order_delivery($1, $2, $3)', [order, state, payload]));
  }, PAGES);
}

/** The logistics copied a phone: written to the history of the client. */
export async function logOrderPhoneCopy(order: string) {
  const me = await requireMe(['logistics', 'admin']);
  const id = z.uuid().parse(order);
  return run(() => db(me, (tx) => tx.q('select public.log_order_phone_copy($1)', [id])));
}
