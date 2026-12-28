import { jwtVerify, SignJWT } from 'jose';

const demoPreview = process.env.VERCEL_ENV === 'preview';
export const SESSION_COOKIE = demoPreview ? 'ajr_preview_session' : 'ajr_session';
export const SESSION_HOURS = 12;

function secret(): Uint8Array {
  if (demoPreview) return new TextEncoder().encode('ajr-demo-only-session-secret-change-me-000');
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.DATABASE_URL || process.env.CRM_DATABASE_URL)
    throw new Error('SESSION_SECRET (32+ belgi) o‘rnatilmagan');
  // Demo database only (no real data): a fixed development secret.
  return new TextEncoder().encode('ajr-demo-only-session-secret-change-me-000');
}

export interface Session {
  uid: string;
  /** when the cookie was signed (seconds) */
  iat: number;
}

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({ typ: 'session' })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    if (payload.typ !== 'session' || typeof payload.sub !== 'string' || typeof payload.iat !== 'number') return null;
    return { uid: payload.sub, iat: payload.iat };
  } catch {
    return null;
  }
}
