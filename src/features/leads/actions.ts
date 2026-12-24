'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { STAGES } from '@/lib/labels';
import { parseAgeGender, parseProblem } from './card/client-fields';
import { orderStart, quickSearch } from './queries';
import { orderSchema } from './schemas';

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

const stageSchema = z.object({
  lead: uuid,
  stage: z.enum(STAGES),
  expected_version: z.number().int().nonnegative(),
  note: text(2000),
  due_at: z.iso.datetime({ offset: true }).optional(),
  reason: z.string().max(40).optional(),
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

const noteSchema = z.object({
  reply_to: z.number().int().positive().optional(),
  mentions: z
    .array(z.object({ id: uuid, tag: z.string().min(1).max(120) }))
    .max(20)
    .optional(),
});

/** A note, an answer to one, or a message for colleagues mentioned with "@". */
export async function addNote(lead: string, note: string, extra: z.input<typeof noteSchema> = {}) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const n = z.string().trim().min(1, 'Avval izoh yozing').max(2000, 'Izoh 2000 belgidan oshmasin').safeParse(note);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  const x = noteSchema.parse(extra);
  return run(async () => {
    const [r] = await db(me, (tx) => tx.q<{ id: number }>('select public.add_note($1, $2, $3) as id', [id, n.data, x]));
    return Number(r!.id);
  }, ['/lidlar', '/baza']);
}

/** The card was opened: messages for me there are read. */
export async function markChatRead(lead: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  return run(() => db(me, (tx) => tx.q('select public.mark_chat_read($1)', [id])));
}

const FIELD_MAX = {
  full_name: 100,
  product_id: 36,
  address: 300,
  problem: 300,
  age: 40,
  for_whom: 100,
  allergy: 200,
  chronic: 300,
  pregnancy: 100,
  previous_product: 200,
} as const;
export type CardField = keyof typeof FIELD_MAX;
const LEAD_FIELDS: CardField[] = ['full_name', 'product_id', 'address'];

/** One row of the client panel, saved as soon as it is typed. "problem" and "age" hold two answers in one line. */
export async function saveField(lead: string, field: CardField, value: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const key = z.enum(Object.keys(FIELD_MAX) as [CardField, ...CardField[]]).parse(field);
  const v = z.string().trim().max(FIELD_MAX[key], `Ko‘pi bilan ${FIELD_MAX[key]} belgi`).safeParse(value);
  if (!v.success) return { ok: false as const, error: v.error.issues[0]!.message };
  if (key === 'full_name' && !v.data) return { ok: false as const, error: 'Mijoz ismini yozing' };
  const age = key === 'age' ? parseAgeGender(v.data) : null;
  if (key === 'age' && !age) return { ok: false as const, error: 'Masalan: 38, ayol' };
  const data = age ?? (key === 'problem' ? parseProblem(v.data) : { [key]: v.data });
  const rpc = LEAD_FIELDS.includes(key) ? 'update_lead' : 'save_customer_profile';
  return run(() => db(me, (tx) => tx.q(`select public.${rpc}($1, $2)`, [id, data])), ['/lidlar', '/baza']);
}

/** Region and district from the list; another district empties the street (update_lead). */
export async function savePlace(lead: string, region: string, district: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const p = z
    .object({ region: z.string().trim().min(1).max(100), district: z.string().trim().max(80) })
    .parse({ region, district });
  return run(() => db(me, (tx) => tx.q('select public.update_lead($1, $2)', [id, p])), ['/lidlar', '/baza']);
}

/** An answer to a question of an illness page ("bosim:0"); health data, kept in the questionnaire. */
export async function saveScriptAnswer(lead: string, question: string, answer: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const v = z.string().trim().max(300, 'Ko‘pi bilan 300 belgi').safeParse(answer);
  if (!v.success) return { ok: false as const, error: v.error.issues[0]!.message };
  const key = z.string().max(30).parse(question);
  return run(() => db(me, (tx) => tx.q('select public.save_script_answer($1, $2, $3)', [id, key, v.data])));
}

/** No control characters: Postgres would refuse them with an error that quotes the health data into the log. */
const plainText = z
  .string()
  .trim()
  .regex(/^\P{Cc}*$/u);
const illnessSchema = z
  .object({
    symptoms: z.array(plainText.min(1).max(80)).max(20),
    stage: plainText.max(80).nullable(),
    /** fills an empty "Muammosi" */
    name: plainText.max(100),
  })
  .nullable();

/** What is marked for one illness of the client; null removes it. Health data, kept in the questionnaire. */
export async function saveIllness(lead: string, illness: string, input: z.input<typeof illnessSchema>) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const key = z.string().max(20).parse(illness);
  const p = illnessSchema.parse(input);
  return run(() => db(me, (tx) => tx.q('select public.save_illness($1, $2, $3)', [id, key, p])));
}

const contactSchema = z.object({
  id: uuid.optional(),
  name: z.string().trim().min(1, 'Ismini yozing').max(100),
  phone: z.string().trim().min(9, 'Raqamni to‘liq yozing').max(30),
});

export async function saveContact(lead: string, input: z.input<typeof contactSchema>) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const c = contactSchema.safeParse(input);
  if (!c.success) return { ok: false as const, error: c.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.save_contact($1, $2)', [id, c.data])));
}

export async function deleteContact(lead: string, contact: string) {
  const me = await requireMe();
  const [id, cid] = [uuid.parse(lead), uuid.parse(contact)];
  return run(() => db(me, (tx) => tx.q('select public.delete_contact($1, $2)', [id, cid])));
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

/** The order window on the board and in "Vazifalar" asks for the client's data when it opens. */
export async function loadOrderStart(lead: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  return run(async () => {
    const start = await db(me, (tx) => orderStart(tx, id));
    if (!start) throw new Error('NOT_FOUND: Lid topilmadi');
    return start;
  });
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
