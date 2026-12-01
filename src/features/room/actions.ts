'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';

const PAGES = ['/', '/xona', '/lidlar', '/vazifalar'];

/** ROP (own room) or admin: give leads to an operator. */
export async function assignLeads(leadIds: string[], operatorId: string) {
  const me = await requireMe(['rop', 'admin']);
  const ids = z.array(z.uuid()).min(1, 'Lid tanlanmagan').max(500).safeParse(leadIds);
  if (!ids.success) return { ok: false as const, error: ids.error.issues[0]!.message };
  const op = z.uuid().parse(operatorId);
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ n: number }>('select public.assign_leads($1::uuid[], $2) as n', [ids.data, op]),
    );
    return r!.n;
  }, PAGES);
}

export async function setPlan(userId: string, month: string, amount: number) {
  const me = await requireMe(['rop', 'admin']);
  const u = z.uuid().parse(userId);
  const m = z.iso.date().parse(month);
  const a = z.number().int().min(0).max(100_000_000_000).safeParse(amount);
  if (!a.success) return { ok: false as const, error: 'Rejani so‘mda yozing' };
  return run(() => db(me, (tx) => tx.q('select public.set_plan($1, $2, $3)', [u, m, a.data])), PAGES);
}

export async function setWorkdays(roomId: string, days: number[]) {
  const me = await requireMe(['rop', 'admin']);
  const r = z.uuid().parse(roomId);
  const d = z.array(z.number().int().min(1).max(7)).min(1, 'Kamida bitta ish kunini tanlang').safeParse(days);
  if (!d.success) return { ok: false as const, error: d.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.set_room_workdays($1, $2::smallint[])', [r, d.data])), PAGES);
}
