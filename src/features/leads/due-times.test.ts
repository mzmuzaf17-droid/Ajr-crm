import { describe, expect, it } from 'vitest';
import { quickChoices, quickDue } from './due-times';

// 2026-12-05 14:30 in Tashkent (UTC+5).
const afternoon = new Date('2026-12-05T09:30:00Z');

describe('quick call-back times (Asia/Tashkent)', () => {
  it('"1 soat" is one hour from now', () => {
    expect(quickDue('1h', afternoon)).toBe('2026-12-05T10:30:00.000Z');
  });

  it('"Bugun 18:00" is 18:00 Tashkent time today', () => {
    expect(quickDue('evening', afternoon)).toBe('2026-12-05T13:00:00.000Z');
  });

  it('"Bugun 18:00" falls back to +1 hour when 18:00 is too close or past', () => {
    const late = new Date('2026-12-05T12:50:00Z'); // 17:50 local
    expect(quickDue('evening', late)).toBe('2026-12-05T13:50:00.000Z');
  });

  it('"Ertaga 10:00" is 10:00 Tashkent time on the next local day', () => {
    expect(quickDue('tomorrow', afternoon)).toBe('2026-12-06T05:00:00.000Z');
  });

  it('after local midnight "Ertaga" means the next local day, not the next UTC day', () => {
    const night = new Date('2026-12-05T19:30:00Z'); // 00:30 on 6 December in Tashkent
    expect(quickDue('tomorrow', night)).toBe('2026-12-07T05:00:00.000Z');
  });

  it('"3 kundan keyin" is 10:00 three local days later', () => {
    expect(quickDue('3days', afternoon)).toBe('2026-12-08T05:00:00.000Z');
  });
});

describe('quick choices shown to the operator (U22)', () => {
  it('offers "Bugun 18:00" in the afternoon', () => {
    expect(quickChoices(afternoon).map(([k]) => k)).toEqual(['1h', 'evening', 'tomorrow', '3days']);
  });

  it('hides "Bugun 18:00" once 18:00 is less than 15 minutes away or past', () => {
    expect(quickChoices(new Date('2026-12-05T12:50:00Z')).map(([k]) => k)).toEqual(['1h', 'tomorrow', '3days']);
    expect(quickChoices(new Date('2026-12-05T17:48:00Z')).map(([k]) => k)).toEqual(['1h', 'tomorrow', '3days']);
  });
});
