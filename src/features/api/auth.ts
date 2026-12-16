import 'server-only';
import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { asService, asUser, toAppError } from '@/lib/db';
import type { Tx } from '@/lib/db/driver';

/** Keys look like ajr_<32 base64url chars>; only their sha256 is stored (app_private.api_keys). */
export const KEY_RE = /^ajr_[A-Za-z0-9_-]{32}$/;
export const keyHash = (key: string) => createHash('sha256').update(key).digest('hex');

/** Runs fn as the key's user (RLS applies); 401 without a valid "Authorization: Bearer <key>", app errors as 400. */
export async function withApiUser(req: Request, fn: (tx: Tx) => Promise<Response>): Promise<Response> {
  const key = /^Bearer (\S+)$/.exec(req.headers.get('authorization') ?? '')?.[1];
  if (!key || !KEY_RE.test(key)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const [row] = await asService((tx) =>
    tx.q<{ u: string | null }>('select app_private.api_key_user($1) as u', [keyHash(key)]),
  );
  if (!row?.u) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  try {
    return await asUser(row.u, fn);
  } catch (e) {
    const err = toAppError(e);
    return NextResponse.json(
      { error: err.code, message: err.message },
      { status: err.code === 'INTERNAL' ? 500 : 400 },
    );
  }
}
