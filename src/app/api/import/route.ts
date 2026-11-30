import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { MAX_FILE_BYTES, mapRows, readTable } from '@/features/import/parse';
import { db, getMe, needsSecondStep } from '@/lib/auth';
import { toAppError } from '@/lib/db';
import { normalizePhone } from '@/lib/phone';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Result = { rows: number; created: number; new_customers: number; returning: number; duplicates: number; errors: { row: number; reason: string }[] };

/** S20 import (AC-120..AC-122): multipart {file, room?, mode: preview|import}. Manager — own room; admin — any room, two-step login. */
export async function POST(req: Request) {
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: 'Ruxsat yo‘q' }, { status: 403 });
  const me = await getMe();
  if (!me || (me.role !== 'manager' && me.role !== 'admin')) return NextResponse.json({ error: 'Faqat ish boshqaruvchi yoki admin' }, { status: 403 });
  if (needsSecondStep(me)) return NextResponse.json({ error: '2 bosqichli kirish kerak' }, { status: 403 });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return NextResponse.json({ error: 'Faylni tanlang' }, { status: 400 });
  if (file.size > MAX_FILE_BYTES) return NextResponse.json({ error: 'Fayl 5 MB dan katta' }, { status: 413 });
  const mode = form!.get('mode') === 'import' ? 'import' : 'preview';
  const room = String(form!.get('room') ?? '') || null;

  let parsed: ReturnType<typeof mapRows>;
  try {
    parsed = mapRows(readTable(file.name, Buffer.from(await file.arrayBuffer())));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Faylni o‘qib bo‘lmadi' }, { status: 400 });
  }
  // The same row twice never makes two leads: Facebook lead ID, else phone + name.
  const rows = parsed.rows.map((r) => ({
    row: r.row,
    name: r.name,
    phone: r.phone,
    product: r.product,
    utm: r.utm,
    answers: r.answers,
    external_id:
      r.externalId ??
      `h:${createHash('sha256').update(`${normalizePhone(r.phone) ?? r.phone}|${r.name.toLocaleLowerCase('uz')}`).digest('hex').slice(0, 32)}`,
  }));
  try {
    const [out] = await db(me, (tx) =>
      tx.q<{ r: Result }>('select public.import_leads($1, $2, $3, $4) as r', [room, file.name.slice(0, 200), JSON.stringify(rows), mode === 'preview']),
    );
    const r = out!.r;
    return NextResponse.json({ mode, ...r, errors: [...parsed.errors, ...r.errors].sort((a, b) => a.row - b.row) });
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json({ error: err.message, code: err.code }, { status: 400 });
  }
}
