import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import { change, chartOf, compact, percent, ticks, type Data } from './chart';
import type { HomeDay } from './home';

const day = (n: number, sum = 0, over: Partial<HomeDay> = {}): HomeDay => ({
  day: n,
  sum,
  count: sum ? 1 : 0,
  won: 0,
  way: sum ? 1 : 0,
  lost: 0,
  ok_sum: 0,
  ok_count: 0,
  leads: 0,
  near: 0,
  ...over,
});
const base: Data = {
  today: '2026-12-26',
  day: { total: 0, before: 0, hours: [{ hour: 0, sum: 0, count: 0 }], prev: [{ hour: 0, sum: 0 }] },
  month: { total: 0, before: 0, days: [day(1)], prev: [{ day: 1, sum: 0 }] },
  year: { total: 0, points: [{ month: 1, sum: 0 }], first: null, last: null },
};
/** December until the given day; November had 30 days. */
const monthOf = (days: HomeDay[], prev = Array.from({ length: 30 }, (_, i) => ({ day: i + 1, sum: 1_400_000 }))) =>
  chartOf('month', {
    ...base,
    today: `2026-12-${String(days.length).padStart(2, '0')}`,
    month: { total: days.reduce((s, d) => s + d.sum, 0), before: 0, days, prev },
  });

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
  it('is high enough for last month too', () => {
    const c = monthOf([day(1, 2e6)], [{ day: 1, sum: 9e6 }]);
    expect(c.levels.at(-1)).toBeGreaterThanOrEqual(9e6);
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
  it('a card has room only for a per cent', () => {
    expect(percent(100, 114)).toEqual({ up: true, value: '14%' });
    expect(percent(100, 91)).toEqual({ up: false, value: '9%' });
    expect(percent(100, 265)).toEqual({ up: true, value: '165%' });
    expect(percent(1, 80)).toEqual({ up: true, value: '999%' });
    expect(percent(0, 9)).toBeNull();
    expect(percent(1000, 1001)).toBeNull();
  });
  it('the day is compared in so‘m', () => {
    const of = (total: number, before: number) =>
      chartOf('day', { ...base, day: { ...base.day, total, before } }).growth;
    expect(of(3_900_000, 2_000_000)).toEqual({ up: true, value: money(1_900_000), than: 'kechagi shu paytdan ko‘p' });
    expect(of(0, 2_000_000)).toMatchObject({ up: false, than: 'kechagi shu paytdan kam' });
    expect(of(0, 0)).toBeNull();
  });
  it('the year needs two different finished months', () => {
    const year = (first: number, last: number, sum = 27) =>
      chartOf('year', { ...base, year: { ...base.year, first: { month: first, sum: 10 }, last: { month: last, sum } } })
        .growth;
    expect(year(9, 11)).toEqual({ up: true, value: '2,7 barobar', than: 'noyabr sentabrdan ko‘p' });
    expect(year(9, 11, 5)).toEqual({ up: false, value: '50%', than: 'noyabr sentabrdan kam' });
    expect(year(11, 11)).toBeNull();
  });
});

describe('month', () => {
  const days = Array.from({ length: 26 }, (_, i) => day(i + 1, i % 7 ? 1e6 : 0));
  it('each day stands by itself; the axis holds the whole month and last month runs to its end', () => {
    const c = monthOf(days);
    expect(c.marks).toHaveLength(26);
    expect(c.marks[0]).toMatchObject({ x: 0, sum: 0 });
    expect(c.marks[25]!.x).toBeCloseTo((100 * 25) / 30);
    expect(c.old).toHaveLength(30);
    expect(c.old.at(-1)!.x).toBeCloseTo((100 * 29) / 30);
    expect(c.names).toEqual(['Shu oy', 'O‘tgan oy']);
    expect(c.total).toBe(days.reduce((s, d) => s + d.sum, 0));
  });
  it('says the day, the sum, how the orders went, and the same day of last month', () => {
    const tip = (d: HomeDay, at = 25) => monthOf([...days.slice(0, at), d]).marks[at]!.tip;
    expect(tip(day(26, 1_600_000, { count: 2, way: 2 }))).toEqual({
      head: 'Bugun, shanba',
      lines: ['Yo‘lda 2', 'o‘tgan oy 1,4 mln'],
    });
    expect(
      monthOf([...days.slice(0, 13), day(14, 3e6, { count: 4, won: 3, way: 0, lost: 1 }), day(15)]).marks[13]!.tip,
    ).toEqual({
      head: '14-dekabr, dushanba',
      lines: ['Uspeshka 3, Atkaz 1', 'o‘tgan oy 1,4 mln'],
    });
    expect(tip(day(26)).lines[0]).toBe('zakaz bo‘lmagan');
  });
  it('without orders last month there is no second line, name or note', () => {
    const c = monthOf(days, [{ day: 1, sum: 0 }]);
    expect(c.old).toEqual([]);
    expect(c.names).toBeNull();
    expect(c.marks[25]!.tip.lines).toEqual(['Yo‘lda 1']);
  });
  it('a longer last month ends with this one', () => {
    const prev = Array.from({ length: 31 }, (_, i) => ({ day: i + 1, sum: 5 }));
    const c = chartOf('month', {
      ...base,
      today: '2027-02-03',
      month: { ...base.month, days: days.slice(0, 3), prev },
    });
    expect(c.old).toHaveLength(28);
    expect(c.old.at(-1)!.x).toBe(100);
  });
  it('labels never touch each other or "Bugun", on any day and any screen', () => {
    for (let n = 1; n <= 31; n++) {
      const c = monthOf(Array.from({ length: n }, (_, i) => day(i + 1)));
      expect(c.labels.filter((l) => l.now).map((l) => l.text)).toEqual(['Bugun']);
      for (const [at, width] of [
        [0, 260],
        [1, 420],
        [2, 700],
      ] as const) {
        const shown = c.labels.filter((l) => l.now || l.on[at]);
        expect(shown.length).toBeGreaterThan(3);
        for (let i = 1; i < shown.length; i++) {
          const need = shown[i]!.now || shown[i - 1]!.now ? 34 : 16;
          expect(((shown[i]!.x - shown[i - 1]!.x) * width) / 100, `day ${n}, ${width}px`).toBeGreaterThanOrEqual(need);
        }
      }
    }
  });
});

describe('day and year', () => {
  it('the hours of today stand over the whole of yesterday', () => {
    const c = chartOf('day', {
      ...base,
      day: {
        total: 16e5,
        before: 12e5,
        hours: [
          { hour: 9, sum: 0, count: 0 },
          { hour: 10, sum: 6e5, count: 1 },
          { hour: 11, sum: 1e6, count: 2 },
        ],
        prev: Array.from({ length: 13 }, (_, i) => ({ hour: 9 + i, sum: i === 1 ? 8e5 : 0 })),
      },
    });
    expect(c.names).toEqual(['Bugun', 'Kecha']);
    expect(c.marks.map((m) => [Math.round(m.x), m.tip.head, m.tip.lines])).toEqual([
      [0, '9:00 dan 10:00 gacha', ['zakaz bo‘lmagan', 'kecha 0']],
      [8, '10:00 dan 11:00 gacha', ['1 ta zakaz', 'kecha 800 ming']],
      [17, '11:00 dan hozirgacha', ['2 ta zakaz', 'kecha 0']],
    ]);
    expect(c.labels.find((l) => l.now)).toMatchObject({ text: 'Hozir' });
    expect(c.labels.at(-1)).toMatchObject({ text: '21:00', x: 100 });
  });
  it('the first hour of the night is one point', () => {
    const c = chartOf('day', base);
    expect(c.marks).toEqual([{ x: 0, sum: 0, tip: { head: '0:00 dan hozirgacha', lines: ['zakaz bo‘lmagan'] } }]);
  });
  it('the year has twelve places, and only the months that came have a bar', () => {
    const c = chartOf('year', {
      ...base,
      today: '2026-03-10',
      year: { total: 6, points: [1, 2, 3].map((month) => ({ month, sum: month })), first: null, last: null },
    });
    expect(c.labels.map((l) => l.text).slice(0, 4)).toEqual(['Yan', 'Fev', 'Mar', 'Apr']);
    expect(c.labels[2]!.now).toBe(true);
    expect(c.marks.map((m) => m.tip.head)).toEqual(['Yanvar', 'Fevral', 'Mart']);
    expect(c.marks[0]!.x).toBeCloseTo(100 / 24);
  });
  it('a small laptop and a wide screen name all twelve months, whatever month it is', () => {
    for (let n = 1; n <= 12; n++) {
      const points = Array.from({ length: n }, (_, i) => ({ month: i + 1, sum: 1 }));
      const c = chartOf('year', { ...base, year: { total: n, points, first: null, last: null } });
      for (const at of [1, 2] as const)
        expect(
          c.labels.filter((l) => l.now || l.on[at]),
          `month ${n}`,
        ).toHaveLength(12);
    }
  });
});
