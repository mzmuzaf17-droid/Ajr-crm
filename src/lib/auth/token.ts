import { jwtVerify, SignJWT } from 'jose';

export const SESSION_COOKIE = 'ajr_session';
export const MFA_PENDING_COOKIE = 'ajr_mfa_pending';
export const SESSION_HOURS = 12;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.DATABASE_URL) throw new Error('SESSION_SECRET (32+ belgi) o‘rnatilmagan');
  // Demo database only (no real data): a fixed development secret.
  return new TextEncoder().encode('ajr-demo-only-session-secret-change-me-000');
}

export interface Session {
  uid: string;
  /** 2 = password + TOTP code (spec 9.8). */
  aal: 1 | 2;
  /** Issue time, seconds since epoch: sessions older than the last password change are rejected. */
  iat: number;
}

export async function signSession(userId: string, aal: 1 | 2 = 1): Promise<string> {
  return new SignJWT({ aal, typ: 'session' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

/** Short-lived proof that the password was correct; the TOTP code is still required. */
export async function signMfaPending(userId: string): Promise<string> {
  return new SignJWT({ typ: 'mfa_pending' }).setProtectedHeader({ alg: 'HS256' }).setSubject(userId).setIssuedAt().setExpirationTime('5m').sign(secret());
}

async function verify(token: string | undefined, typ: string) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    if (payload.typ !== typ || typeof payload.sub !== 'string') return null;
    return payload;
  } catch {
    return null;
  }
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  const p = await verify(token, 'session');
  return p && typeof p.iat === 'number' ? { uid: p.sub!, aal: p.aal === 2 ? 2 : 1, iat: p.iat } : null;
}

export async function verifyMfaPending(token: string | undefined): Promise<string | null> {
  return (await verify(token, 'mfa_pending'))?.sub ?? null;
}
