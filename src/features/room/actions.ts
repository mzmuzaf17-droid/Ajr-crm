'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import type { DeliveryState } from '@/features/delivery/rules';
import { db, requireMe } from '@/lib/auth';

const PAGES = ['/', '/xona', '/lidlar', '/vazifalar'];

/** ROP (own room) or admin: give leads to an operator. */
export async function assignLeads(leadIds: string[], operatorId: string, reason = '') {
  const me = await requireMe(['rop', 'admin']);
  const ids = z.array(z.uuid()).min(1, 'Lid tanlanmagan').max(500).safeParse(leadIds);
  if (!ids.success) return { ok: false as const, error: ids.error.issues[0]!.message };
  const op = z.uuid().parse(operatorId);
  const why = z.string().trim().max(300).parse(reason) || null;
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ n: number }>('select public.assign_leads($1::uuid[], $2, $3) as n', [ids.data, op, why]),
    );
    return r!.n;
  }, PAGES);
}

export interface OwnerPeriod {
  lead_id: string;
  user_id: string;
  name: string;
  since: Date;
  until: Date | null;
  reason: string | null;
  orders: {
    id: string;
    at: string;
    total: number;
    state: DeliveryState | null;
    items: { name: string; qty: number }[];
  }[];
}
export interface OwnerChoice {
  id: string;
  name: string;
  rop: string | null;
  open_leads: number;
  overdue: number;
  sold_at: Date | null;
  worked: boolean;
}

/** "Mas’ul xodim" on the card: who worked with the client and when, and who can take it now. */
export async function loadOwners(leadId: string) {
  const me = await requireMe(['rop', 'admin']);
  const id = z.uuid().parse(leadId);
  return run(() =>
    db(me, async (tx) => {
      const [history, choices] = await Promise.all([
        tx.q<OwnerPeriod>('select * from public.lead_owners($1)', [id]),
        tx.q<OwnerChoice>('select * from public.owner_candidates($1)', [id]),
      ]);
      return { history, choices };
    }),
  );
}

export async function setPlan(userId: string, month: string, amount: number) {
  const me = await requireMe(['rop', 'admin']);
  const u = z.uuid().parse(userId);
  const m = z.iso.date().parse(month);
  const a = z.number().int().min(0).max(100_000_000_000).safeParse(amount);
  if (!a.success) return { ok: false as const, error: 'Rejani so‘mda yozing' };
  return run(() => db(me, (tx) => tx.q('select public.set_plan($1, $2, $3)', [u, m, a.data])), PAGES);
}

export type DistributionMode = 'manual' | 'auto' | 'quota';
/** 18.4: the room's way of giving out new leads and where each operator stands (public.lead_distribution). */
export interface Distribution {
  mode: DistributionMode;
  /** false: the ROP has not chosen yet, `mode` is what happens now */
  chosen: boolean;
  leads: number;
  sum: number;
  waiting: number;
  operators: {
    id: string;
    name: string;
    today: number;
    given: number;
    sold: number;
    ready: boolean;
    turn: number;
    /** The last day off (that day included); null — at work */
    off_until: string | null;
  }[];
}

const distributionSchema = z.object({
  mode: z.enum(['manual', 'auto', 'quota'], 'Taqsimlash usulini tanlang'),
  leads: z.number().int().min(1, 'Lid soni 1 dan 100 gacha bo‘lsin').max(100, 'Lid soni 1 dan 100 gacha bo‘lsin'),
  sum: z.number().int().min(1, 'Zakaz summasini so‘mda yozing').max(100_000_000_000, 'Zakaz summasi juda katta'),
});

/** Returns how many waiting leads were given to operators at once. */
export async function setDistribution(roomId: string, mode: DistributionMode, leads: number, sum: number) {
  const me = await requireMe(['rop', 'admin']);
  const r = z.uuid().parse(roomId);
  const d = distributionSchema.safeParse({ mode, leads, sum });
  if (!d.success) return { ok: false as const, error: d.error.issues[0]!.message };
  return run(async () => {
    const [row] = await db(me, (tx) =>
      tx.q<{ n: number }>('select public.set_lead_distribution($1, $2, $3, $4) as n', [
        r,
        d.data.mode,
        d.data.leads,
        d.data.sum,
      ]),
    );
    return row!.n;
  }, PAGES);
}

/** Off through `until` (YYYY-MM-DD), or back at work (null). Returns how many waiting leads were given at once. */
export async function setOperatorOff(userId: string, until: string | null) {
  const me = await requireMe(['rop', 'admin']);
  const u = z.uuid().parse(userId);
  const d = z.iso.date().nullable().safeParse(until);
  if (!d.success) return { ok: false as const, error: 'Sanani tanlang' };
  return run(async () => {
    const [row] = await db(me, (tx) => tx.q<{ n: number }>('select public.set_operator_off($1, $2) as n', [u, d.data]));
    return row!.n;
  }, PAGES);
}

export async function setWorkdays(roomId: string, days: number[]) {
  const me = await requireMe(['rop', 'admin']);
  const r = z.uuid().parse(roomId);
  const d = z.array(z.number().int().min(1).max(7)).min(1, 'Kamida bitta ish kunini tanlang').safeParse(days);
  if (!d.success) return { ok: false as const, error: d.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.set_room_workdays($1, $2::smallint[])', [r, d.data])), PAGES);
}
