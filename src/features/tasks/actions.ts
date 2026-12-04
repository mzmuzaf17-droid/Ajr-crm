'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { findTaskLeads } from './lead-options';

const PAGES = ['/', '/vazifalar', '/lidlar', '/baza'];

export async function completeTask(id: string) {
  const me = await requireMe();
  const tid = z.uuid().parse(id);
  return run(() => db(me, (tx) => tx.q('select public.complete_task($1)', [tid])), PAGES);
}

export async function rescheduleTask(id: string, due: string) {
  const me = await requireMe();
  const tid = z.uuid().parse(id);
  const at = z.iso.datetime({ offset: true }).parse(due);
  return run(() => db(me, (tx) => tx.q('select public.reschedule_task($1, $2)', [tid, at])), PAGES);
}

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Vazifa nomini yozing').max(200),
  due_at: z.iso.datetime({ offset: true }),
  lead_id: z.uuid().optional(),
});

export async function createTask(input: z.input<typeof taskSchema>) {
  const me = await requireMe();
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  if (Date.parse(parsed.data.due_at) < Date.now() - 60_000)
    return { ok: false as const, error: 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang' };
  const paths = parsed.data.lead_id ? [...PAGES, `/lid/${parsed.data.lead_id}`] : PAGES;
  return run(() => db(me, (tx) => tx.q('select public.create_task($1)', [parsed.data])), paths);
}

export async function searchTaskLeads(value: unknown) {
  const me = await requireMe();
  const term = z.string().trim().min(2).max(60).safeParse(value);
  if (!term.success) return [];
  return db(me, (tx) => findTaskLeads(tx, term.data));
}
