import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { flatten } from '@/features/inbound/parse';
import { parseCall } from '@/features/telephony/parse';
import { asService, toAppError } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const MAX_BYTES = 16 * 1024;

function safeEqualHex(a: string, b: string) {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

/**
 * Call result from the SIP server / PBX (D7). JSON or form; token: X-Ajr-Token header or ?token=.
 * Fields: call_id, ext, phone, direction (in|out), status (answered|no_answer|busy|failed), duration, recording_url
 * — or Asterisk CDR names (uniqueid, src, dst, disposition, billsec).
 */
export async function POST(req: Request) {
  const text = await req.text();
  if (text.length > MAX_BYTES) return NextResponse.json({ error: 'too large' }, { status: 413 });
  const url = new URL(req.url);
  let raw: Record<string, string>;
  try {
    raw = (req.headers.get('content-type') ?? '').includes('application/json')
      ? flatten(JSON.parse(text || '{}'))
      : Object.fromEntries(new URLSearchParams(text));
  } catch {
    return NextResponse.json({ error: 'bad request' }, { status: 400 });
  }
  const token = req.headers.get('x-ajr-token') ?? url.searchParams.get('token') ?? '';
  try {
    const [s] = await asService((tx) =>
      tx.q<{ hash: string }>(`select hash from app_private.secrets where key = 'telephony'`),
    );
    if (!s || !token || !safeEqualHex(createHash('sha256').update(token).digest('hex'), s.hash))
      return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

    const call = parseCall(raw);
    if (!call.call_id) return NextResponse.json({ ok: true, status: 'test' });
    const [r] = await asService((tx) =>
      tx.q<{ r: Record<string, unknown> }>('select public.log_call($1) as r', [call]),
    );
    return NextResponse.json(r!.r);
  } catch (e) {
    const err = toAppError(e);
    if (err.code === 'BAD_INPUT') return NextResponse.json({ error: err.message }, { status: 422 });
    return NextResponse.json({ error: 'temporary error' }, { status: 503 });
  }
}
