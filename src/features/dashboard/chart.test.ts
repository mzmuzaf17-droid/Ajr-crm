import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import { change, chartOf, compact, ticks } from './chart';

const base = {
  today: '2026-12-24',
  day: { total: 0, before: 0, points: [{ minute: 0, sum: 0 }] },
  month: { total: 0, before: 0, points: [{ day: 1, sum: 0 }] },
  year: { total: 0, points: [{ month: 1, sum: 0 }], first: null, last: null },
};

describe('axis', () => {
  it('writes short sums', () => {
    expect([0, 400_000, 2_500_000, 40_000_000, 1_200_000_000].map(compact)).toEqual([
      '0',
      '400 ming',
      '2,5 mln',
      '40 mln',
      '1,2 mlrd',
    ]);
  });
  it('takes round steps that hold the highest value', () => {
    expect(ticks(32_950_000)).toEqual([0, 10e6, 20e6, 30e6, 40e6]);
    expect(ticks(3_900_000)).toEqual([0, 1e6, 2e6, 3e6, 4e6]);
    expect(ticks(40e6).at(-1)).toBe(40e6);
    expect(ticks(0)).toEqual([0, 1000, 2000, 3000, 4000]);
    for (const n of [1, 999, 123_456, 7_654_321, 98_765_432_100]) expect(ticks(n).at(-1)!).toBeGreaterThanOrEqual(n);
  });
});

describe('growth', () => {
  it('per cent, times, or nothing to compare with', () => {
    expect(change(100, 118)).toEqual({ up: true, value: '18%' });
    expect(change(100, 80)).toEqual({ up: false, value: '20%' });
    expect(change(100, 265)).toEqual({ up: true, value: '2,7 barobar' });
    expect(change(100, 100)).toEqual({ up: null, value: '0%' });
    expect(change(0, 100)).toBeNull();
  });
  it('the day is compared in so‘m', () => {
    const day = (total: number, before: number) =>
      chartOf('day', { ...base, day: { ...base.day, total, before } }).growth;
    expect(day(3_900_000, 2_000_000)).toEqual({ up: true, value: money(1_900_000), than: 'kechagi shu paytdan ko‘p' });
    expect(day(0, 2_000_000)).toMatchObject({ up: false, than: 'kechagi shu paytdan kam' });
    expect(day(0, 0)).toBeNull();
  });
  it('the year needs two different finished months', () => {
    const year = (first: number, last: number) =>
      chartOf('year', { ...base, year: { ...base.year, first: { month: first, sum: 10 }, last: { month: last, sum: 27 } } }).growth;
    expect(year(1, 11)).toEqual({ up: true, value: '2,7 barobar', than: 'yanvardan noyabrgacha' });
    expect(year(11, 11)).toBeNull();
  });
});

describe('places', () => {
  const month = (n: number) =>
    chartOf('month', {
      ...base,
      month: { total: n, before: 0, points: Array.from({ length: n }, (_, i) => ({ day: i + 1, sum: i + 1 })) },
    });
  it('the last day is at the right edge and always has a label', () => {
    expect(month(24).labels.map((l) => l.text)).toEqual(['1-dek', '6', '12', '18', '24-dek']);
    expect(month(24).marks.at(-1)).toMatchObject({ x: 100, tip: '24-dekabrgacha' });
    expect(month(1).labels).toEqual([{ x: 100, text: '1-dek' }]);
    for (let n = 2; n <= 31; n++) {
      const xs = month(n).labels.map((l) => l.x);
      for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!, `day ${n}`).toBeGreaterThan(9);
    }
  });
  it('the hours of the day follow the clock', () => {
    const c = chartOf('day', {
      ...base,
      day: { total: 5, before: 0, points: [540, 600, 630].map((minute, i) => ({ minute, sum: i })) },
    });
    expect(c.marks.map((m) => [Math.round(m.x), m.tip])).toEqual([
      [0, '9:00 gacha'],
      [67, '10:00 gacha'],
      [100, '10:30 gacha'],
    ]);
    expect(c.labels.map((l) => l.text)).toEqual(['9:00', '10:00']);
  });
});
