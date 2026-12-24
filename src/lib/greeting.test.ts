import { describe, expect, it } from 'vitest';
import { greeting } from './greeting';

describe('greeting (Asia/Tashkent, UTC+5)', () => {
  it.each([
    ['2026-12-24T00:00:00Z', 'Xayrli tong'], // 05:00
    ['2026-12-24T05:59:00Z', 'Xayrli tong'], // 10:59
    ['2026-12-24T06:00:00Z', 'Xayrli kun'], // 11:00
    ['2026-12-24T12:59:00Z', 'Xayrli kun'], // 17:59
    ['2026-12-24T13:00:00Z', 'Xayrli kech'], // 18:00
    ['2026-12-24T19:00:00Z', 'Xayrli kech'], // 00:00
    ['2026-12-24T23:59:00Z', 'Xayrli kech'], // 04:59
  ])('%s → %s', (at, text) => expect(greeting(new Date(at))).toBe(text));
});
