import { describe, expect, it } from 'vitest';
import { addDays, addMonths, dayLabel, monthGrid, parseTime, rangeLabel, stepTime, timeSlots } from './calendar';

describe('Uzbek calendar helpers (U21)', () => {
  it('adds days across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('adds months and keeps the day inside the target month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-01-15', -1)).toBe('2025-12-15');
  });

  it('month grid starts on Monday and covers the whole month', () => {
    const g = monthGrid(2026, 11); // December 2026: 1 Dec is a Tuesday
    expect(g[0]![0]).toBe('2026-11-30');
    expect(g.flat()).toContain('2026-12-31');
    expect(g.every((w) => w.length === 7)).toBe(true);
  });

  it('labels a day as "19-dek, juma"', () => {
    expect(dayLabel('2026-12-19')).toBe('19-dek, shanba');
    expect(dayLabel('2026-12-18')).toBe('18-dek, juma');
    expect(dayLabel('2027-01-04')).toBe('4-yan, dushanba');
  });

  it('reads typed times in 24-hour form', () => {
    expect(parseTime('14:30')).toBe('14:30');
    expect(parseTime('1430')).toBe('14:30');
    expect(parseTime('9:5')).toBe('09:05');
    expect(parseTime('9')).toBe('09:00');
    expect(parseTime('09.15')).toBe('09:15');
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('12:60')).toBeNull();
    expect(parseTime('abc')).toBeNull();
    expect(parseTime('')).toBeNull();
  });

  it('steps a time by 15 minutes and stays within the day', () => {
    expect(stepTime('10:00', 15)).toBe('10:15');
    expect(stepTime('10:07', 15)).toBe('10:15');
    expect(stepTime('10:07', -15)).toBe('10:00');
    expect(stepTime('23:50', 15)).toBe('23:45');
    expect(stepTime('00:05', -15)).toBe('00:00');
  });

  it('lists 15-minute slots', () => {
    expect(timeSlots('09:00', '10:00')).toEqual(['09:00', '09:15', '09:30', '09:45']);
  });
});

describe('rangeLabel', () => {
  it('one day, days of one month, days of two months', () => {
    expect(rangeLabel('2026-12-18', '2026-12-18')).toBe('18-dek');
    expect(rangeLabel('2026-12-01', '2026-12-18')).toBe('1–18-dek');
    expect(rangeLabel('2026-11-28', '2026-12-03')).toBe('28-noy – 3-dek');
    expect(rangeLabel('2025-12-01', '2026-12-18')).toBe('1-dek – 18-dek');
  });
});
