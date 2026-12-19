'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { DELIVERY_STATES, RETURN_REASONS } from './rules';

const schema = z.object({
  order: z.uuid(),
  state: z.enum(DELIVERY_STATES),
  expected_version: z.number().int().nonnegative(),
  courier_id: z.uuid().optional(),
  delivery_date: z.iso.date().optional(),
  reason: z.enum(RETURN_REASONS).optional(),
  note: z
    .string()
    .trim()
    .max(300, 'Izoh 300 belgidan oshmasin')
    .optional()
    .or(z.literal('').transform(() => undefined)),
});

/** One delivery step of a confirmed order (B1). The rules are in public.set_order_delivery. */
export async function setOrderDelivery(input: z.input<typeof schema>) {
  const me = await requireMe();
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { order, state, ...payload } = parsed.data;
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { state: string; version: number } }>('select public.set_order_delivery($1, $2, $3) as r', [
        order,
        state,
        payload,
      ]),
    );
    return r!.r;
  }, ['/', '/vazifalar']);
}
