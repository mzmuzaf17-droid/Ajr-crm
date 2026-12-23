import { describe, expect, it } from 'vitest';
import { CARD_SPLIT_DEFAULT, CARD_SPLIT_MAX, CARD_SPLIT_MIN, clampSplit, parseSplit } from './ui-prefs';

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
