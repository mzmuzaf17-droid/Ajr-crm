import { Secret, TOTP } from 'otpauth';

/** RFC 6238 TOTP, 6 digits, 30 s — works with Google Authenticator, Microsoft Authenticator, etc. */
export function newSecret(): string {
  return new Secret({ size: 20 }).base32;
}

function totp(secret: string, label = 'admin') {
  return new TOTP({ issuer: 'AJR CRM', label, algorithm: 'SHA1', digits: 6, period: 30, secret: Secret.fromBase32(secret) });
}

export function otpauthUri(secret: string, label: string): string {
  return totp(secret, label).toString();
}

/** Accepts the current code and one step either side (clock drift). */
export function checkCode(secret: string, code: string): boolean {
  const c = code.replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return false;
  return totp(secret).validate({ token: c, window: 1 }) !== null;
}

export function currentCode(secret: string): string {
  return totp(secret).generate();
}
