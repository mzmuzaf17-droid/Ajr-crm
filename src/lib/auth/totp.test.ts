import { describe, expect, it } from 'vitest';
import { checkCode, currentCode, newSecret, otpauthUri } from './totp';

describe('TOTP (spec 9.8)', () => {
  it('accepts the current code and rejects others', () => {
    const s = newSecret();
    expect(checkCode(s, currentCode(s))).toBe(true);
    expect(checkCode(s, '000000') && checkCode(s, '000001')).toBe(false);
    expect(checkCode(s, 'abc')).toBe(false);
  });
  it('builds an otpauth URI for the QR code', () => expect(otpauthUri(newSecret(), '+998900000001')).toMatch(/^otpauth:\/\/totp\/AJR%20CRM:/));
});
