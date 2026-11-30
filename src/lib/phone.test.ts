import { describe, expect, it } from 'vitest';
import { formatPhone, maskPhone, normalizePhone } from './phone';

describe('normalizePhone (spec 6.8)', () => {
  it.each([
    ['+998 90 123 45 67', '+998901234567'],
    ['998901234567', '+998901234567'],
    ['901234567', '+998901234567'],
    ['90-123-45-67', '+998901234567'],
    ['(90) 123 45 67', '+998901234567'],
    ['+998 (90) 123-45-67', '+998901234567'],
  ])('%s -> %s', (raw, e164) => expect(normalizePhone(raw)).toBe(e164));

  it.each(['', '12345', '+7 916 123 45 67', '+1 555 123 4567'])('rejects %s', (raw) => expect(normalizePhone(raw)).toBeNull());
});

describe('masking (AC-31)', () => {
  it('masks the middle digits', () => expect(maskPhone('+998901234567')).toBe('+998 90 *** 45 67'));
  it('formats the full number', () => expect(formatPhone('+998901234567')).toBe('+998 90 123 45 67'));
});
