import { describe, expect, it } from 'vitest';
import { dueTone, parseCollapsed } from './board-prefs';

describe('due colour on a kanban card', () => {
  // 2026-12-02 12:00 in Tashkent (UTC+5)
  const now = new Date('2026-12-02T07:00:00Z').getTime();
  it('past time is overdue', () => {
    expect(dueTone('2026-12-02T06:59:00Z', now)).toBe('overdue');
    expect(dueTone('2026-11-30T10:00:00Z', now)).toBe('overdue');
  });
  it('later today (Tashkent day) is today', () => {
    expect(dueTone('2026-12-02T18:30:00Z', now)).toBe('today'); // 23:30 local
  });
  it('tomorrow or no task is calm', () => {
    expect(dueTone('2026-12-02T19:00:00Z', now)).toBeNull(); // 00:00 local, next day
    expect(dueTone(null, now)).toBeNull();
  });
});

describe('collapsed columns cookie', () => {
  it('keeps only known stages, once', () => {
    expect(parseCollapsed('refused,invalid,refused,bogus')).toEqual(['refused', 'invalid']);
    expect(parseCollapsed(undefined)).toEqual([]);
    expect(parseCollapsed('')).toEqual([]);
  });
});
