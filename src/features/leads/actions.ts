'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { isCustomStage, STAGES, type Stage } from '@/lib/labels';
import { quickSearch } from './queries';

const PAGES = ['/', '/lidlar', '/baza', '/baza/xaridorlar', '/vazifalar', '/analitika'];
const uuid = z.uuid();
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .or(z.literal('').transform(() => undefined));

const newLeadSchema = z.object({
  full_name: z.string().trim().min(1, 'Mijoz ismini yozing').max(100),
  phone: z.string().trim().min(9, 'Telefon raqamini yozing').max(30),
  product_id: uuid.optional().or(z.literal('').transform(() => undefined)),
  source_id: uuid.optional().or(z.literal('').transform(() => undefined)),
  region: text(100),
  address: text(300),
  note: text(2000),
  pipeline: z.enum(['lidlar', 'baza']).optional(),
});

export async function createLead(input: z.input<typeof newLeadSchema>) {
  const me = await requireMe();
  const parsed = newLeadSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(async () => {
    const rpc = parsed.data.pipeline === 'baza' ? 'public.create_baza_lead' : 'public.create_lead';
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { id: string; duplicate: boolean } }>(`select ${rpc}($1) as r`, [parsed.data]),
    );
    return r!.r;
  }, PAGES);
}

export async function startReactivation(previousLeadId: string) {
  const me = await requireMe();
  const id = uuid.parse(previousLeadId);
  return run(async () => {
    const [row] = await db(me, (tx) =>
      tx.q<{ r: { id: string } }>('select public.create_baza_lead($1) as r', [{ previous_lead_id: id }]),
    );
    return row!.r;
  }, PAGES);
}

const orderSchema = z.object({
  total: z.coerce.number().int().positive('Buyurtma summasini yozing'),
  course_days: z.coerce
    .number()
    .int()
    .min(1, 'Kurs kunlarini yozing (1–365)')
    .max(365, 'Kurs kunlarini yozing (1–365)'),
  address: text(300),
  delivery_date: z.iso
    .date()
    .optional()
    .or(z.literal('').transform(() => undefined)),
  note: text(1000),
  items: z
    .array(z.object({ product_id: uuid, qty: z.coerce.number().int().min(1).max(100) }))
    .min(1, 'Kamida bitta mahsulot tanlang'),
});

const stageSchema = z.object({
  lead: uuid,
  stage: z.string().refine((s) => (STAGES as string[]).includes(s) || isCustomStage(s)) as z.ZodType<Stage>,
  expected_version: z.number().int().nonnegative(),
  note: text(2000),
  due_at: z.iso.datetime({ offset: true }).optional(),
  reason: z.string().max(40).optional(),
  reason_id: uuid.optional(),
  order: orderSchema.optional(),
});

export async function changeStage(input: z.input<typeof stageSchema>) {
  const me = await requireMe();
  const parsed = stageSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { lead, stage, ...payload } = parsed.data;
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { suggest_close: boolean; attempts: number } }>('select public.change_stage($1, $2, $3) as r', [
        lead,
        stage,
        payload,
      ]),
    );
    return r!.r;
  }, PAGES);
}

export async function addNote(lead: string, note: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const n = z.string().trim().min(1, 'Izoh bo‘sh').max(2000).safeParse(note);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.add_note($1, $2)', [id, n.data])), ['/lidlar', '/baza']);
}

const editSchema = z.object({
  full_name: z.string().trim().min(1, 'Mijoz ismini yozing').max(100),
  region: z.string().trim().max(100),
  address: z.string().trim().max(300),
  product_id: z.string(),
});

export async function updateLead(lead: string, input: z.input<typeof editSchema>) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const parsed = editSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.update_lead($1, $2)', [id, parsed.data])), PAGES);
}

export async function revealPhone(lead: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  return run(async () => {
    const [r] = await db(me, (tx) => tx.q<{ r: string }>('select public.get_full_phone($1) as r', [id]));
    return r!.r;
  });
}

export async function logPhoneCopy(lead: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  return run(() => db(me, (tx) => tx.q('select public.log_phone_copy($1)', [id])));
}

export async function pinNote(eventId: number, pin: boolean) {
  const me = await requireMe();
  const id = z.number().int().positive().parse(eventId);
  return run(() => db(me, (tx) => tx.q('select public.pin_note($1, $2)', [id, pin])));
}

const profileSchema = z.object({
  for_whom: z.string().trim().max(100),
  age: z
    .string()
    .trim()
    .regex(/^\d{0,3}$/, 'Yoshni raqam bilan yozing'),
  gender: z.enum(['', 'ayol', 'erkak']),
  problem: z.string().trim().max(300),
  since: z.string().trim().max(100),
  previous_product: z.string().trim().max(200),
  chronic: z.string().trim().max(300),
  pregnancy: z.string().trim().max(100),
  allergy: z.string().trim().max(200),
});

/** Client card "Tahrirlash": name/region/address/product + the BAD questionnaire, one save. */
export async function saveClient(
  lead: string,
  base: z.input<typeof editSchema>,
  profile: z.input<typeof profileSchema>,
  extra: Record<string, string> = {},
) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const b = editSchema.safeParse(base);
  if (!b.success) return { ok: false as const, error: b.error.issues[0]!.message };
  const p = profileSchema.safeParse(profile);
  if (!p.success) return { ok: false as const, error: p.error.issues[0]!.message };
  const x = z.record(z.string().max(31), z.string().max(500)).parse(extra);
  return run(
    () =>
      db(me, async (tx) => {
        await tx.q('select public.update_lead($1, $2)', [id, b.data]);
        await tx.q('select public.save_customer_profile($1, $2)', [id, p.data]);
        if (Object.keys(x).length) await tx.q('select public.save_lead_extra($1, $2)', [id, x]);
      }),
    ['/lidlar', '/baza'],
  );
}

const closeSchema = z.object({
  ids: z.array(uuid).min(1, 'Lid tanlanmagan').max(500, 'Bir martada 500 tagacha lid'),
  stage: z.enum(['refused', 'invalid']),
  reason: z.enum(['expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other', 'wrong_number', 'duplicate']),
  note: text(500),
});

/** "Tanlash": close several leads as Atkaz / Spam with one reason. */
export async function closeLeads(input: z.input<typeof closeSchema>) {
  const me = await requireMe();
  const parsed = closeSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  const { ids, stage, reason, note } = parsed.data;
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ n: number }>('select public.close_leads($1::uuid[], $2, $3, $4) as n', [ids, stage, reason, note ?? null]),
    );
    return r!.n;
  }, PAGES);
}

/** Ctrl+K search (name, last 4 digits or full phone). */
export async function searchLeads(q: string) {
  const me = await requireMe();
  const term = z.string().trim().min(2).max(60).safeParse(q);
  if (!term.success) return [];
  return db(me, (tx) => quickSearch(tx, term.data));
}

/** "Tayyor izoh" phrases of my own (V7-7): only the author sees them (RLS), at most 50 (add_note_template). */
export async function addNoteTemplate(input: string) {
  const me = await requireMe();
  const t = z.string().trim().min(1, 'Matnni yozing').max(300, 'Ko‘pi bilan 300 belgi').safeParse(input);
  if (!t.success) return { ok: false as const, error: t.error.issues[0]!.message };
  return run(async () => {
    const [r] = await db(me, (tx) => tx.q<{ id: string }>('select public.add_note_template($1) as id', [t.data]));
    return { id: r!.id, text: t.data };
  });
}

export async function deleteNoteTemplate(id: string) {
  const me = await requireMe();
  const tid = uuid.parse(id);
  return run(() => db(me, (tx) => tx.q('delete from public.note_templates where id = $1', [tid])));
}

/** Saved views (backend step 6): the current list filter under a name, per user (save_view). */
export async function saveView(path: '/lidlar' | '/baza', name: string, query: string) {
  const me = await requireMe();
  const p = z.enum(['/lidlar', '/baza']).parse(path);
  const n = z.string().trim().min(1, 'Nomini yozing').max(40, 'Ko‘pi bilan 40 belgi').safeParse(name);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  const q = z.string().max(1000).parse(query);
  return run(() => db(me, (tx) => tx.q('select public.save_view($1, $2, $3)', [p, n.data, q])), [p]);
}

export async function deleteView(id: string) {
  const me = await requireMe();
  const vid = uuid.parse(id);
  return run(() => db(me, (tx) => tx.q('select public.delete_view($1)', [vid])), ['/lidlar', '/baza']);
}
