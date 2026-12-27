import { describe, expect, it } from 'vitest';
import { date, dueTone, duration, fromLocal, groupDigits, localDateISO, money, oneLine, pct, shortWhen, when, faceColor } from './format';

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

describe('dueTone (kanban due chip)', () => {
  const now = new Date('2026-11-29T07:00:00Z'); // 12:00 Tashkent
  it('past → overdue', () => expect(dueTone('2026-11-29T06:59:00Z', now)).toBe('overdue'));
  it('later today (Tashkent) → today', () => expect(dueTone('2026-11-29T18:59:00Z', now)).toBe('today'));
  it('after local midnight → later', () => expect(dueTone('2026-11-29T19:00:00Z', now)).toBe('later'));
  it('no due → none', () => expect(dueTone(null, now)).toBe('none'));
});

describe('oneLine (card note preview)', () => {
  it('joins lines and trims', () => expect(oneLine('  Qimmat dedi\n\nertaga  qayta ')).toBe('Qimmat dedi ertaga qayta'));
  it('cuts long text with an ellipsis', () => expect(oneLine('a'.repeat(200), 10)).toBe('aaaaaaaaa…'));
  it('empty → null', () => expect(oneLine('  \n ')).toBeNull());
});

describe('shortWhen (kanban chip)', () => {
  const now = new Date('2026-11-29T07:00:00Z'); // 12:00 Tashkent
  it('today → time only', () => expect(shortWhen('2026-11-29T09:30:00Z', now)).toBe('14:30'));
  it('yesterday / tomorrow → word', () => {
    expect(shortWhen('2026-11-28T09:30:00Z', now)).toBe('kecha');
    expect(shortWhen('2026-11-30T05:00:00Z', now)).toBe('ertaga');
  });
  it('other days → short date', () => expect(shortWhen('2026-12-07T05:00:00Z', now)).toBe('7-dek'));
});

describe('faceColor', () => {
  it('gives one person the same colour every time, and people different ones', () => {
    expect(faceColor('Madina Karimova')).toBe(faceColor(' madina  karimova '));
    const names = ['Madina', 'Sevara', 'Iroda', 'Feruza', 'Zuhra', 'Sherzod', 'Nilufar', 'Bekzod', 'Lola', 'Rustam'];
    expect(new Set(names.map(faceColor)).size).toBeGreaterThan(4);
  });
  it('works without a name', () => expect(faceColor(null)).toMatch(/^#[0-9a-f]{6}$/));
});
