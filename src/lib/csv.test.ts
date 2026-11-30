import { describe, expect, it } from 'vitest';
import { csvCell } from './csv';

describe('CSV export cells (AC-63)', () => {
  it('quotes separators and quotes', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell(null)).toBe('');
    expect(csvCell(12500)).toBe('12500');
  });
  it('neutralises spreadsheet formulas from public forms', () => {
    for (const evil of ['=HYPERLINK("http://x","y")', '+1+1', '-2+3', '@SUM(A1)', '\t=1', '\r=1']) {
      const out = csvCell(evil);
      expect(out.replace(/^"/, '')).toMatch(/^'/);
    }
  });
  it('keeps plain negative numbers as numbers', () => {
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('+998901234567')).toBe('+998901234567');
    expect(csvCell('-1500')).toBe('-1500');
  });
});
