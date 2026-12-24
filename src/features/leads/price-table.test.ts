import { describe, expect, it } from 'vitest';
import { tablePrice } from './price-table';

/** docs/loyiha.md 4.6: the price table; the sum itself is still typed by hand. */
describe('tablePrice', () => {
  it.each([
    [1, 400_000],
    [4, 950_000],
    [5, 1_150_000],
    [6, 1_350_000],
    [10, 2_250_000],
  ])('%i pieces cost %i', (qty, sum) => {
    expect(tablePrice(qty)).toBe(sum);
  });

  it.each([0, 2, 3])('%i pieces are not in the table', (qty) => {
    expect(tablePrice(qty)).toBeNull();
  });
});
