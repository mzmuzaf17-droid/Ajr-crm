import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { flatten, parseApplication } from '@/features/inbound/parse';
import { asService, toAppError } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BYTES = 64 * 1024;

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/** Inbound webhook (spec 8.1): Tilda (form-urlencoded) and Zapier/Make (JSON). */
export async function POST(req: Request, { params }: { params: Promise<{ sourceKey: string }> }) {
  const { sourceKey } = await params;
  if (!/^[A-Za-z0-9_-]{24,64}$/.test(sourceKey)) return NextResponse.json({ error: 'not found' }, { status: 404 });

  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'too large' }, { status: 413 });

  let raw: Record<string, string>;
  const type = req.headers.get('content-type') ?? '';
  try {
    raw = type.includes('application/json') ? flatten(JSON.parse(text || '{}')) : Object.fromEntries(new URLSearchParams(text));
  } catch {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const app = parseApplication(raw);
  const token = req.headers.get('x-ajr-token') ?? new URL(req.url).searchParams.get('token') ?? app.token;

  try {
    const [src] = await asService((tx) =>
      tx.q<{ secret_hash: string | null }>('select secret_hash from public.sources where public_key = $1 and is_active', [sourceKey]),
    );
    const given = createHash('sha256').update(token ?? '').digest('hex');
    if (!src?.secret_hash || !token || !safeEqualHex(given, src.secret_hash)) {
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    }
    if (app.isTest) return NextResponse.json({ ok: true, status: 'test' });

    const [r] = await asService((tx) =>
      tx.q<{ res: { status: string; lead_id?: string } }>('select public.ingest_application($1, $2, $3) as res', [
        sourceKey,
        app.externalId,
        { name: app.name, phone: app.phone, product: app.product, utm: app.utm, answers: app.answers },
      ]),
    );
    return NextResponse.json({ ok: true, status: r?.res.status });
  } catch (e) {
    const err = toAppError(e);
    if (err.code === 'RATE_LIMIT') return NextResponse.json({ error: 'rate limited' }, { status: 429 });
    if (err.code === 'SOURCE_NOT_FOUND') return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
    // 5xx: the source retries; idempotency stops double writes.
    return NextResponse.json({ error: 'temporary error' }, { status: 503 });
  }
}
