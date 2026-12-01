import { describe, expect, it } from 'vitest';
import { date, duration, fromLocal, groupDigits, localDateISO, money, pct, when } from './format';

describe('format (docs/ui.md 7)', () => {
  it('money uses spaces and so‘m', () => expect(money(760000)).toBe('760 000 so‘m'));
  it('date in Tashkent', () => expect(date('2026-11-29T12:20:00Z')).toBe('29-noyabr'));
  it('when: today / tomorrow / other', () => {
    const now = new Date('2026-11-29T07:00:00Z'); // 12:00 Tashkent
    expect(when('2026-11-29T09:30:00Z', now)).toBe('bugun 14:30');
    expect(when('2026-11-30T05:00:00Z', now)).toBe('ertaga 10:00');
    expect(when('2026-11-25T12:20:00Z', now)).toBe('25-noyabr, 17:20');
  });
  it('local midnight boundary', () => expect(localDateISO('2026-11-29T19:30:00Z')).toBe('2026-11-30'));
  it('fromLocal converts Tashkent time to UTC', () => expect(fromLocal('2026-11-30', '10:00').toISOString()).toBe('2026-11-30T05:00:00.000Z'));
  it('duration', () => {
    expect(duration(12)).toBe('12 daq');
    expect(duration(130)).toBe('2 soat');
    expect(duration(3 * 1440 + 5)).toBe('3 kun');
  });
  it('pct', () => expect(pct(8, 40)).toBe('20%'));
});

describe('groupDigits (money inputs)', () => {
  it('keeps digits only and groups them by three', () => {
    expect(groupDigits('40000000')).toBe('40 000 000');
    expect(groupDigits('1 150 000 so‘m')).toBe('1 150 000');
    expect(groupDigits('007')).toBe('7');
    expect(groupDigits('')).toBe('');
  });
});
