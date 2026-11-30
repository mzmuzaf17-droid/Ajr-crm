import { describe, expect, it } from 'vitest';
import { rangeStart, sharesTo100 } from './analytics';

describe('analytics helpers (AC-110, AC-112)', () => {
  it('period start in days', () => {
    expect(rangeStart('kun7', '2026-11-30')).toBe('2026-11-24');
    expect(rangeStart('kun30', '2026-11-30')).toBe('2026-11-01');
    expect(rangeStart('oy', '2026-11-30')).toBe('2026-11-01');
    expect(rangeStart('kun7', '2026-03-02')).toBe('2026-02-24');
  });
  it('shares add up to exactly 100', () => {
    expect(sharesTo100([1, 1, 1])).toEqual([34, 33, 33]);
    expect(sharesTo100([9, 7, 4, 2, 1, 1])).toHaveLength(6);
    expect(sharesTo100([9, 7, 4, 2, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
    expect(sharesTo100([0, 0])).toEqual([0, 0]);
  });
});
