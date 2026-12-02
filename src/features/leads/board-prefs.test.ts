import { describe, expect, it } from 'vitest';
import { parseCollapsed } from './board-prefs';

describe('collapsed columns cookie', () => {
  it('keeps only known stages, once', () => {
    expect(parseCollapsed('refused,invalid,refused,bogus')).toEqual(['refused', 'invalid']);
    expect(parseCollapsed(undefined)).toEqual([]);
    expect(parseCollapsed('')).toEqual([]);
  });
});
