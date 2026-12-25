import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { parseApplication, readBody } from '@/features/inbound/parse';
import { asService, toAppError } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BYTES = 64 * 1024;

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

const sorted = (o: Record<string, string>) => Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1));

/**
 * Lead intake (docs/loyiha.md 6, C8): website forms (form-urlencoded), Facebook/Instagram lead forms
 * via Zapier/Make (JSON, Meta field_data) and a Telegram bot (JSON). Token: X-Ajr-Token header or ?token=.
 */
export async function POST(req: Request, { params }: { params: Promise<{ sourceKey: string }> }) {
  const { sourceKey } = await params;
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(sourceKey)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'too large' }, { status: 413 });

  let raw: Record<string, string>;
  try {
    raw = readBody(text, req.headers.get('content-type') ?? '');
  } catch {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const app = parseApplication(raw);
  const data = {
    full_name: app.name,
    phone: app.phone,
    product: app.product,
    region: app.region,
    address: app.address,
    note: app.note,
    external_id: app.externalId,
  };
  /** 18.3: an application that gives no lead waits for the ROP in "Arizalar". Null when even that failed. */
  const keep = (reason: 'no_phone' | 'empty_phone' | 'bad_phone' | 'error') =>
    asService((tx) =>
      tx.q('select public.keep_application($1, $2, $3)', [
        sourceKey,
        { ...data, fields: app.fields, phones: app.phones },
        reason,
      ]),
    ).then(
      () => 'kept',
      (e: unknown) => {
        // The list of this source is full (a flood): sending it again would change nothing.
        if (e instanceof Error && e.message.startsWith('TOO_MANY')) {
          console.error('An application was not kept: the list of this source is full', sourceKey);
          return 'full';
        }
        // Only the code: the database repeats the refused row, with the client in it, in its message.
        console.error('An application was not kept', (e as { code?: string }).code);
        return null;
      },
    );
  /** The sender sees the error. Telegram shows it to nobody and sends the same again, holding back what came after. */
  const refuse = (body: object, status: string | null) =>
    status && 'update_id' in raw ? NextResponse.json({ ok: true, status }) : NextResponse.json(body, { status: 422 });
  const token = req.headers.get('x-ajr-token') ?? new URL(req.url).searchParams.get('token') ?? app.token;
  let allowed = false;

  try {
    const [src] = await asService((tx) =>
      tx.q<{ secret_hash: string | null }>(
        `select secret_hash from public.sources where public_key = $1 and is_active and kind <> 'manual'`,
        [sourceKey],
      ),
    );
    const given = createHash('sha256')
      .update(token ?? '')
      .digest('hex');
    if (!src?.secret_hash || !token || !safeEqualHex(given, src.secret_hash)) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    allowed = true;
    // A connection test (no data at all) is accepted without creating a lead.
    if (app.isTest) return NextResponse.json({ ok: true, status: 'test' });
    if (app.noPhone) {
      const message = app.noPhone.empty
        ? 'Telefon maydoni bo‘sh keldi.'
        : 'Telefon topilmadi. Telefon maydonini "phone" deb nomlang.';
      const kept = await keep(app.noPhone.empty ? 'empty_phone' : 'no_phone');
      return refuse({ error: 'no phone', message, fields: app.fields }, kept);
    }

    const [r] = await asService((tx) =>
      tx.q<{ r: { id: string; duplicate: boolean } }>('select public.ingest_lead($1, $2) as r', [
        sourceKey,
        {
          ...data,
          // Which form and its other answers: two different forms are not a double click (18.5). Answers may be about
          // health, so only a digest, keyed with the token the database does not hold.
          form: createHmac('sha256', token)
            .update(JSON.stringify([raw.formid, raw.formname, sorted(app.utm), sorted(app.answers)]))
            .digest('hex'),
        },
      ]),
    );
    return NextResponse.json({ ok: true, status: r?.r.duplicate ? 'duplicate' : 'created' });
  } catch (e) {
    // Only the message goes to the log: the other fields of a database error repeat the application.
    const err = toAppError(new Error(e instanceof Error ? e.message : 'unknown'));
    if (err.code === 'BAD_PHONE') return refuse({ error: 'bad phone' }, await keep('bad_phone'));
    if (err.code === 'BAD_SOURCE') return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    // The sender tries again; when that works, the kept one closes by itself. Nothing is kept from an unchecked sender.
    if (allowed) await keep('error');
    return NextResponse.json({ error: 'temporary error' }, { status: 503 });
  }
}
