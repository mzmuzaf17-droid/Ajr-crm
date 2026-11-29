import { jwtVerify, SignJWT } from 'jose';

export const SESSION_COOKIE = 'ajr_session';
export const SESSION_HOURS = 12;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.DATABASE_URL) throw new Error('SESSION_SECRET (32+ belgi) o‘rnatilmagan');
  // Demo database only (no real data): a fixed development secret.
  return new TextEncoder().encode('ajr-demo-only-session-secret-change-me-000');
}

export async function signSession(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(secret());
}

export async function verifySession(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ['HS256'] });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}
