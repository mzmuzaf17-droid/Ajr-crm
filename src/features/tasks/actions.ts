'use server';
import { z } from 'zod';
import { orderSchema } from '@/features/leads/schemas';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { STAGES } from '@/lib/labels';
import { NOTE_MAX } from './course';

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

const closeSchema = z.object({
  note: z.string().trim().max(2000, 'Izoh 2000 belgidan oshmasin').optional(),
  next_due_at: z.iso.datetime({ offset: true }).optional(),
  /** how it went; kept in the history */
  result: z.enum(['talked', 'no_answer']).optional(),
  stage: z.enum(STAGES).optional(),
  /** what the new stage asks (change_stage) */
  data: z
    .object({
      expected_version: z.number().int().nonnegative().optional(),
      due_at: z.iso.datetime({ offset: true }).optional(),
      reason: z.string().max(40).optional(),
      note: z.string().trim().max(2000).optional(),
      order: orderSchema.optional(),
    })
    .optional(),
});

/** Close a task on the card: with words, with the next call, or together with a new stage (U31). */
export async function closeTask(id: string, input: z.input<typeof closeSchema>) {
  const me = await requireMe();
  const tid = z.uuid().parse(id);
  const p = closeSchema.safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.close_task($1, $2)', [tid, p.data])), PAGES);
}

const taskSchema = z.object({
  title: z.string().trim().min(1, 'Vazifa nomini yozing').max(200),
  due_at: z.iso.datetime({ offset: true }),
  lead_id: z.uuid().optional(),
  /** myself, the operator of the client or the ROP of the room */
  assignee_id: z.uuid().optional(),
});

export async function createTask(input: z.input<typeof taskSchema>) {
  const me = await requireMe();
  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.create_task($1)', [parsed.data])), PAGES);
}

const courseSchema = z.object({
  result: z.enum(['helped', 'not_yet', 'complaint', 'no_answer']),
  note: z.string().trim().max(NOTE_MAX, `Izoh ${NOTE_MAX} belgidan oshmasin`).optional(),
});

/** B2.4: the answer of "Natija qo‘ng‘irog‘i". */
export async function saveCourseResult(id: string, input: z.input<typeof courseSchema>) {
  const me = await requireMe();
  const tid = z.uuid().parse(id);
  const p = courseSchema.safeParse(input);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  return run(async () => {
    const [row] = await db(me, (tx) =>
      tx.q<{ r: { next_due_at?: string; to_rop?: boolean } }>('select public.save_course_result($1, $2) as r', [
        tid,
        p.data,
      ]),
    );
    return row!.r;
  }, PAGES);
}

/** B2.5: "Qayta sotuv" → the client's new card in the Baza; the task is finished in the same transaction. */
export async function startResale(id: string) {
  const me = await requireMe();
  const tid = z.uuid().parse(id);
  return run(async () => {
    const [row] = await db(me, (tx) => tx.q<{ r: { id: string } }>('select public.start_resale($1) as r', [tid]));
    return row!.r;
  }, PAGES);
}
