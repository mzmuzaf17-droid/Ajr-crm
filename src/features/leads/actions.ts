'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { STAGES } from '@/lib/labels';

const PAGES = ['/', '/lidlar', '/vazifalar', '/analitika'];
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
  region: text(100),
  address: text(300),
  note: text(2000),
});

export async function createLead(input: z.input<typeof newLeadSchema>) {
  const me = await requireMe();
  const parsed = newLeadSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message };
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { id: string; duplicate: boolean } }>('select public.create_lead($1) as r', [parsed.data]),
    );
    return r!.r;
  }, PAGES);
}

const orderSchema = z.object({
  total: z.coerce.number().int().positive('Buyurtma summasini yozing'),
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
  stage: z.enum(STAGES),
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

export async function addNote(lead: string, note: string) {
  const me = await requireMe();
  const id = uuid.parse(lead);
  const n = z.string().trim().min(1, 'Izoh bo‘sh').max(2000).safeParse(note);
  if (!n.success) return { ok: false as const, error: n.error.issues[0]!.message };
  return run(() => db(me, (tx) => tx.q('select public.add_note($1, $2)', [id, n.data])), ['/lidlar']);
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
