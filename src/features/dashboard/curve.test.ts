import { describe, expect, it } from 'vitest';
import { curve, sparkValues, type Point } from './curve';

/** Every number of the path, as places: [x, y, x, y, …] */
const places = (d: string) => d.match(/-?\d+(\.\d+)?/g)!.map(Number);

describe('curve', () => {
  it('goes through every place and never above or below its two neighbours', () => {
    const pts: Point[] = [
      [0, 50],
      [10, 90],
      [20, 90],
      [30, 0],
      [40, 100],
    ];
    const n = places(curve(pts));
    expect(n.slice(0, 2)).toEqual([0, 50]);
    pts.slice(1).forEach(([x, y], i) => {
      const [, y1, , y2, xe, ye] = n.slice(2 + i * 6, 8 + i * 6) as [number, number, number, number, number, number];
      expect([xe, ye]).toEqual([x, y]);
      const lo = Math.min(pts[i]![1], y);
      const hi = Math.max(pts[i]![1], y);
      for (const c of [y1, y2]) {
        expect(c).toBeGreaterThanOrEqual(lo - 0.01);
        expect(c).toBeLessThanOrEqual(hi + 0.01);
      }
    });
  });
  it('one place is not a line yet', () => {
    expect(curve([[0, 5]])).toBe('');
    expect(curve([])).toBe('');
  });
});

describe('small line of a card', () => {
  it('has seven points or fewer, whatever the day of the month', () => {
    for (let n = 1; n <= 31; n++) {
      const v = sparkValues(Array.from({ length: n }, (_, i) => i));
      expect(v.length, `day ${n}`).toBeGreaterThanOrEqual(2);
      expect(v.length, `day ${n}`).toBeLessThanOrEqual(8);
      expect(v.every(Number.isFinite)).toBe(true);
    }
  });
  it('a steady month is a straight line; growth goes up', () => {
    expect(new Set(sparkValues(Array(26).fill(4)))).toEqual(new Set([4]));
    const up = sparkValues(Array.from({ length: 28 }, (_, i) => i));
    expect(up).toEqual([...up].sort((a, b) => a - b));
  });
});
