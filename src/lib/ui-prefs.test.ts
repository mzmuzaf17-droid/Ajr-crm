import { describe, expect, it } from 'vitest';
import {
  addRecent,
  CARD_SPLIT_DEFAULT,
  CARD_SPLIT_MAX,
  CARD_SPLIT_MIN,
  clampSplit,
  parseRecent,
  parseSplit,
} from './ui-prefs';

describe('lead card pane width (V7-8)', () => {
  it('is 20% … 30% with a 20% default (U31)', () => {
    expect([CARD_SPLIT_MIN, CARD_SPLIT_DEFAULT, CARD_SPLIT_MAX]).toEqual([20, 20, 30]);
  });

  it('reads the cookie value, clamped to whole percents', () => {
    expect(parseSplit('24')).toBe(24);
    expect(parseSplit('20')).toBe(20);
    expect(parseSplit('30')).toBe(30);
    expect(parseSplit('12')).toBe(20);
    expect(parseSplit('55')).toBe(30);
    expect(parseSplit('24.6')).toBe(25);
  });

  it('falls back to the default for anything else', () => {
    expect(parseSplit(undefined)).toBe(20);
    expect(parseSplit('')).toBe(20);
    expect(parseSplit('abc')).toBe(20);
    expect(parseSplit('NaN')).toBe(20);
  });

  it('clamps a dragged value', () => {
    expect(clampSplit(19.2)).toBe(20);
    expect(clampSplit(27.4)).toBe(27);
    expect(clampSplit(31)).toBe(30);
  });
});

describe('recently opened leads (U33)', () => {
  const me = '00000000-0000-4000-8000-0000000000aa';
  const other = '00000000-0000-4000-8000-0000000000bb';
  const lead = (n: number) => `10000000-0000-4000-8000-00000000000${n}`;

  it('keeps the last five, newest first, each once', () => {
    let v: string | undefined;
    for (const n of [1, 2, 3, 2, 4, 5, 6]) v = addRecent(v, me, lead(n));
    expect(parseRecent(v, me)).toEqual([6, 5, 4, 2, 3].map(lead));
  });

  it('belongs to one user: another login on the same computer starts empty', () => {
    const mine = addRecent(undefined, me, lead(1));
    expect(parseRecent(mine, other)).toEqual([]);
    expect(parseRecent(addRecent(mine, other, lead(2)), other)).toEqual([lead(2)]);
  });

  it('ignores anything that is not a lead id', () => {
    expect(parseRecent(undefined, me)).toEqual([]);
    expect(parseRecent(`${me}.x.${lead(1)}.' or 1=1`, me)).toEqual([lead(1)]);
    expect(addRecent(undefined, me, 'x')).toBe(me);
  });
});
