import { describe, expect, it } from 'vitest';
import { addDays, dmy, MONTHS, monthGrid, timeSlots, weekDays, weekStart } from './calendar';

describe('Uzbek calendar helpers (S23, AC-153, AC-154)', () => {
  it('month grid starts on Monday and covers the whole month', () => {
    const g = monthGrid(2026, 10); // November 2026: the 1st is a Sunday
    expect(g[0]![0]).toBe('2026-10-26');
    expect(g[0]![6]).toBe('2026-11-01');
    expect(g.flat()).toContain('2026-11-30');
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
  it('formats as kk.oo.yyyy and names months in Uzbek', () => {
    expect(dmy('2026-11-05')).toBe('05.11.2026');
    expect(MONTHS[10]).toBe('Noyabr');
  });
  it('week helpers', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2026-11-29')).toBe('2026-11-23');
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07');
    expect(weekDays('2026-11-30')).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
  });
  it('time slots inside a shift, every 15 minutes', () => {
    const s = timeSlots('09:00', '10:00');
    expect(s).toEqual(['09:00', '09:15', '09:30', '09:45']);
  });
});
