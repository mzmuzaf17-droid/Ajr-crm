'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { run, type ActionResult } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { toAppError } from '@/lib/db';

const uuid = z.uuid();
const version = z.number().int().positive().nullable();
const stage = z.enum(['new', 'no_answer', 'callback', 'ordered', 'lost']);
const leadPaths = (id: string) => [`/lid/${id}`, '/mijozlar', '/xona', '/lidlar'];

export async function changeStage(input: {
  leadId: string;
  to: string;
  payload?: Record<string, unknown>;
  version: number | null;
}) {
  const me = await requireMe();
  const v = z
    .object({ leadId: uuid, to: stage, payload: z.record(z.string(), z.unknown()).default({}), version })
    .parse(input);
  return run(
    () =>
      db(me, (tx) => tx.q('select public.change_stage($1, $2, $3, $4) as v', [v.leadId, v.to, v.payload, v.version])),
    leadPaths(v.leadId),
  );
}

export async function reviewOrder(input: {
  leadId: string;
  decision: 'confirm' | 'reject';
  reason?: string;
  dueAt?: string;
  version: number | null;
}) {
  const me = await requireMe(['manager', 'admin']);
  const v = z
    .object({
      leadId: uuid,
      decision: z.enum(['confirm', 'reject']),
      reason: z.string().max(500).optional(),
      dueAt: z.string().optional(),
      version,
    })
    .parse(input);
  return run(
    () =>
      db(me, (tx) =>
        tx.q('select public.review_order($1, $2, $3, $4)', [
          v.leadId,
          v.decision,
          { reason: v.reason ?? null, due_at: v.dueAt ?? null },
          v.version,
        ]),
      ),
    leadPaths(v.leadId),
  );
}

export async function logCallAttempt(leadId: string) {
  const me = await requireMe();
  const id = uuid.parse(leadId);
  return run(() => db(me, (tx) => tx.q('select public.log_call_attempt($1)', [id])), leadPaths(id));
}

export async function updateLeadFields(input: {
  leadId: string;
  fields: Record<string, string | null>;
  version: number | null;
}) {
  const me = await requireMe();
  const v = z
    .object({
      leadId: uuid,
      fields: z.record(
        z.enum([
          'full_name',
          'region_id',
          'district_id',
          'street_address',
          'landmark',
          'product_interest',
          'ord_number',
        ]),
        z.string().max(300).nullable(),
      ),
      version,
    })
    .parse(input);
  return run(
    () => db(me, (tx) => tx.q('select public.update_lead_fields($1, $2, $3)', [v.leadId, v.fields, v.version])),
    leadPaths(v.leadId),
  );
}

const cartLine = z.object({
  productId: uuid,
  qty: z.number().int().min(0).max(999),
  priceKind: z.enum(['lead', 'standard', 'base', 'manual']).nullable(),
  manualPrice: z.number().int().positive().nullable().optional(),
});

/** Several cart lines in one transaction (product dialog: "bir nechtasini birdaniga"). */
export async function setCartItems(input: {
  leadId: string;
  lines: z.input<typeof cartLine>[];
  version: number | null;
}) {
  const me = await requireMe();
  const v = z.object({ leadId: uuid, lines: z.array(cartLine).min(1).max(20), version }).parse(input);
  return run(
    () =>
      db(me, async (tx) => {
        let ver = v.version;
        for (const l of v.lines) {
          const [r] = await tx.q<{ v: number }>('select public.set_cart_item($1, $2, $3, $4, $5, $6) as v', [
            v.leadId,
            l.productId,
            l.qty,
            l.priceKind,
            l.manualPrice ?? null,
            ver,
          ]);
          ver = r!.v;
        }
        return ver;
      }),
    leadPaths(v.leadId),
  );
}

export async function createTask(input: {
  leadId: string;
  kind: string;
  dueAt: string;
  assignee?: string | null;
  note?: string;
}) {
  const me = await requireMe();
  const v = z
    .object({
      leadId: uuid,
      kind: z.enum(['callback', 'retry', 'reminder', 'check_order']),
      dueAt: z.string().min(10),
      assignee: uuid.nullable().optional(),
      note: z.string().max(500).optional(),
    })
    .parse(input);
  return run(
    () =>
      db(me, (tx) =>
        tx.q('select public.create_task($1, $2, $3, $4, $5)', [
          v.leadId,
          v.kind,
          v.dueAt,
          v.assignee ?? null,
          v.note ?? null,
        ]),
      ),
    leadPaths(v.leadId),
  );
}

export async function completeTask(taskId: string, leadId: string) {
  const me = await requireMe();
  return run(
    () => db(me, (tx) => tx.q('select public.complete_task($1)', [uuid.parse(taskId)])),
    leadPaths(uuid.parse(leadId)),
  );
}

export async function moveTask(taskId: string, leadId: string, dueAt: string) {
  const me = await requireMe();
  return run(
    () =>
      db(me, (tx) => tx.q('select public.move_task($1, $2)', [uuid.parse(taskId), z.string().min(10).parse(dueAt)])),
    leadPaths(uuid.parse(leadId)),
  );
}

export async function postMessage(input: { leadId: string; body: string; mentions: string[] }) {
  const me = await requireMe();
  const v = z
    .object({ leadId: uuid, body: z.string().trim().min(1).max(2000), mentions: z.array(uuid).max(20) })
    .parse(input);
  return run(
    () => db(me, (tx) => tx.q('select public.post_message($1, $2, $3::uuid[])', [v.leadId, v.body, v.mentions])),
    [`/lid/${v.leadId}`],
  );
}

export async function lockLead(
  leadId: string,
  force = false,
): Promise<ActionResult<{ ok: boolean; holder?: string; readonly?: boolean }>> {
  const me = await requireMe();
  const id = uuid.parse(leadId);
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{ r: { ok: boolean; holder?: string; readonly?: boolean } }>('select public.lock_lead($1, $2) as r', [
        id,
        force,
      ]),
    );
    return r!.r;
  });
}

export async function unlockLead(leadId: string) {
  const me = await requireMe();
  await db(me, (tx) => tx.q('select public.unlock_lead($1)', [uuid.parse(leadId)]));
}

export async function hourLoad(leadId: string, dateISO: string) {
  const me = await requireMe();
  const v = z.object({ id: uuid, d: z.iso.date() }).parse({ id: leadId, d: dateISO });
  return run(async () => {
    const rows = await db(me, (tx) =>
      tx.q<{ h: number; cnt: number }>('select * from public.operator_hour_load($1, $2::date)', [v.id, v.d]),
    );
    return Object.fromEntries(rows.map((r) => [r.h, r.cnt])) as Record<number, number>;
  });
}

export async function checkDuplicate(phone: string) {
  const me = await requireMe(['operator', 'manager', 'admin']);
  const p = z.string().max(40).parse(phone);
  return run(async () => {
    const [r] = await db(me, (tx) =>
      tx.q<{
        r: {
          exists: boolean;
          valid: boolean;
          owner_name?: string;
          created_at?: string;
          total?: number;
          lead_id?: string;
        };
      }>('select public.check_duplicate($1) as r', [p]),
    );
    return r!.r;
  });
}

export type NewLeadState = { error?: string } | undefined;

export async function createManualLead(_: NewLeadState, form: FormData): Promise<NewLeadState> {
  const me = await requireMe(['operator', 'manager', 'admin']);
  const parsed = z
    .object({
      phone: z.string().min(9).max(40),
      full_name: z.string().max(120).optional(),
      kind: z.enum(['manual', 'incoming_call']),
      product_interest: z.string().max(120).optional(),
      note: z.string().max(2000).optional(),
      room_id: z.union([uuid, z.literal('')]).optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: 'Telefon raqamini to‘g‘ri kiriting' };
  const v = parsed.data;
  let id: string;
  try {
    const [r] = await db(me, (tx) =>
      tx.q<{ id: string }>('select public.create_manual_lead($1, $2, $3, $4, $5, $6) as id', [
        v.phone,
        v.full_name ?? null,
        v.kind,
        v.product_interest || null,
        v.note ?? null,
        v.room_id || null,
      ]),
    );
    id = r!.id;
  } catch (e) {
    return { error: toAppError(e).message };
  }
  redirect(`/lid/${id}`);
}

export async function assignLeads(input: { leadIds: string[]; operatorId: string }) {
  const me = await requireMe(['manager', 'admin']);
  const v = z.object({ leadIds: z.array(uuid).min(1).max(500), operatorId: uuid }).parse(input);
  return run(
    () => db(me, (tx) => tx.q('select public.assign_leads($1::uuid[], $2)', [v.leadIds, v.operatorId])),
    ['/xona', '/lidlar'],
  );
}

export async function reassignLeads(input: { leadIds: string[]; toId: string; reason: string }) {
  const me = await requireMe(['manager', 'admin']);
  const v = z.object({ leadIds: z.array(uuid).min(1).max(1000), toId: uuid, reason: z.string().max(500) }).parse(input);
  return run(
    () => db(me, (tx) => tx.q('select public.reassign_leads($1::uuid[], $2, $3)', [v.leadIds, v.toId, v.reason])),
    ['/xona', '/lidlar'],
  );
}

/** "Operator ketdi" (spec 6.5): all open leads of one operator to another. */
export async function reassignAllOpen(input: { fromId: string; toId: string; reason: string }) {
  const me = await requireMe(['manager', 'admin']);
  const v = z.object({ fromId: uuid, toId: uuid, reason: z.string().max(500) }).parse(input);
  return run(
    () =>
      db(me, async (tx) => {
        const ids = await tx.q<{ id: string }>(
          `select id from public.leads where assigned_to = $1 and stage in ('new','no_answer','callback')`,
          [v.fromId],
        );
        if (ids.length === 0) return 0;
        const [r] = await tx.q<{ n: number }>('select public.reassign_leads($1::uuid[], $2, $3) as n', [
          ids.map((i) => i.id),
          v.toId,
          v.reason,
        ]);
        return r!.n;
      }),
    ['/xona'],
  );
}

export async function sendToRoom(leadId: string, roomId: string) {
  const me = await requireMe(['admin']);
  return run(
    () => db(me, (tx) => tx.q('select public.send_to_room($1, $2)', [uuid.parse(leadId), uuid.parse(roomId)])),
    ['/xonasiz'],
  );
}

export async function setLeadCost(roomId: string, cost: number) {
  const me = await requireMe(['manager', 'admin']);
  return run(
    () =>
      db(me, (tx) =>
        tx.q('select public.set_room_lead_cost($1, $2)', [
          uuid.parse(roomId),
          z.number().int().min(0).max(10_000_000).parse(cost),
        ]),
      ),
    ['/xona'],
  );
}

/** Tags on a lead (S18, AC-105): whoever may change the lead sets them; logged as tags_changed. */
export async function setLeadTags(leadId: string, tagIds: string[]) {
  const me = await requireMe();
  const v = z.object({ leadId: uuid, tagIds: z.array(uuid).max(20) }).parse({ leadId, tagIds });
  return run(() => db(me, (tx) => tx.q('select public.set_lead_tags($1, $2::uuid[])', [v.leadId, v.tagIds])), leadPaths(v.leadId));
}

/** Operator's saved filters (S18, AC-101): private, at most 10. `query` is the list's own query string. */
export async function saveFilter(name: string, query: string) {
  const me = await requireMe(['operator']);
  const v = z.object({ name: z.string().trim().min(1, 'Filtrga nom bering').max(40), query: z.string().max(500) }).safeParse({ name, query });
  if (!v.success) return { ok: false as const, error: v.error.issues[0]?.message ?? 'Ma’lumot noto‘g‘ri' };
  const clean = new URLSearchParams(v.data.query);
  return run(() => db(me, (tx) => tx.q('select public.save_filter($1, $2)', [v.data.name, clean.toString()])), ['/mijozlar']);
}

export async function deleteFilter(id: string) {
  const me = await requireMe(['operator']);
  const v = uuid.parse(id);
  return run(() => db(me, (tx) => tx.q('select public.delete_filter($1)', [v])), ['/mijozlar']);
}

/** Pinned note at the top of the lead card (S19, AC-115); every change is logged. */
export async function setPinnedNote(leadId: string, note: string) {
  const me = await requireMe();
  const v = z.object({ leadId: uuid, note: z.string().max(500, 'Izoh 500 belgidan oshmasin') }).safeParse({ leadId, note });
  if (!v.success) return { ok: false as const, error: v.error.issues[0]?.message ?? 'Ma’lumot noto‘g‘ri' };
  return run(() => db(me, (tx) => tx.q('select public.set_pinned_note($1, $2)', [v.data.leadId, v.data.note])), leadPaths(v.data.leadId));
}

/** Undo my last stage change within 30 s (S22, AC-141). */
export async function undoStageChange(leadId: string) {
  const me = await requireMe();
  const v = uuid.parse(leadId);
  return run(() => db(me, (tx) => tx.q('select public.undo_stage_change($1)', [v])), leadPaths(v));
}

/** Lost leads pool → operator, reopened with the "Qayta ochish" rule (S22, AC-142). */
export async function reopenToOperator(input: { leadIds: string[]; operatorId: string; note: string }) {
  const me = await requireMe(['manager', 'admin']);
  const v = z.object({ leadIds: z.array(uuid).min(1).max(200), operatorId: uuid, note: z.string().max(300) }).parse(input);
  return run(
    () => db(me, (tx) => tx.q<{ n: number }>('select public.reopen_to_operator($1::uuid[], $2, $3) as n', [v.leadIds, v.operatorId, v.note])),
    ['/yoqotilganlar', '/xona', '/lidlar'],
  );
}
