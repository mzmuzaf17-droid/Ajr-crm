import { describe, expect, it } from 'vitest';
import { periodRange } from './period';

// 20:00 UTC on 24 December is already 25 December in Tashkent.
const now = new Date('2026-12-24T20:00:00Z');

describe('periodRange', () => {
  it('is this month up to today by default', () => {
    expect(periodRange({}, now)).toEqual({ from: '2026-12-01', to: '2026-12-25', key: 'oy' });
  });
  it.each([
    ['bugun', '2026-12-25'],
    ['hafta', '2026-12-19'],
    ['30', '2026-11-26'],
  ])('%s', (davr, from) => {
    expect(periodRange({ davr }, now)).toEqual({ from, to: '2026-12-25', key: davr });
  });
  it('takes the chosen days and ignores broken ones', () => {
    expect(periodRange({ dan: '2026-11-01', gacha: '2026-11-30' }, now)).toMatchObject({
      from: '2026-11-01',
      key: 'tanlov',
    });
    expect(periodRange({ dan: '2026-11-30', gacha: '2026-11-01' }, now).key).toBe('oy');
    expect(periodRange({ dan: '2026-02-01', gacha: '2026-02-31' }, now).key).toBe('oy');
    expect(periodRange({ dan: '2026-13-45', gacha: '2026-14-01' }, now).key).toBe('oy');
  });
});
