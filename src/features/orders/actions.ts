'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { ALL_ROLES } from '@/lib/labels';

const PAGES = ['/buyurtmalar', '/', '/lidlar', '/analitika'];
const uuid = z.uuid();

/** ROP: Yangi → Tasdiqlandi. The database checks the role and room. */
export async function approveOrder(order: string) {
  const me = await requireMe(ALL_ROLES);
  const id = uuid.parse(order);
  return run(() => db(me, (tx) => tx.q('select public.order_approve($1)', [id])), PAGES);
}

/** Logistics: Tasdiqlandi → Kuryerga topshirildi. */
export async function handOrder(order: string, courier: string) {
  const me = await requireMe(ALL_ROLES);
  const id = uuid.parse(order);
  const c = uuid.safeParse(courier);
  if (!c.success) return { ok: false as const, error: 'Kuryerni tanlang' };
  return run(() => db(me, (tx) => tx.q('select public.order_hand($1, $2)', [id, c.data])), PAGES);
}

/** Logistics: Kuryerga topshirildi → Muvaffaqiyatli | Rad etildi (reason required). */
export async function closeOrder(order: string, result: 'success' | 'refused', reason: string) {
  const me = await requireMe(ALL_ROLES);
  const id = uuid.parse(order);
  const r = z.enum(['success', 'refused']).parse(result);
  const why = z.string().trim().max(500, 'Sabab 500 belgidan oshmasin').safeParse(reason);
  if (!why.success) return { ok: false as const, error: why.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.order_close($1, $2, $3)', [id, r, why.data])), PAGES);
}
