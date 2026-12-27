import { describe, expect, it } from 'vitest';
import { savedText } from './course';

describe('savedText (B2.4)', () => {
  it('says what happens next', () => {
    expect(savedText('helped', {})).toBe('Yozildi: foyda bor');
    expect(savedText('no_answer', { next_due_at: '2027-01-02T05:00:00Z' })).toMatch(/^Ertaga/);
    expect(savedText('no_answer', {})).toMatch(/^3 marta/);
    expect(savedText('complaint', { to_rop: true })).toMatch(/ROPga/);
    expect(savedText('complaint', { to_rop: false })).toBe('Yozildi: shikoyat bor');
  });
});
