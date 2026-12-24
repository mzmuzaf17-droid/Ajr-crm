import { describe, expect, it } from 'vitest';
import { REGIONS } from './labels';
import { findPlaces, PLACE_REGIONS, PLACES, placesOf } from './places';

describe('places', () => {
  it('has the same 14 regions as the rest of the CRM', () => {
    expect([...PLACE_REGIONS].sort()).toEqual([...REGIONS].sort());
  });
  it('has places in every region, none twice', () => {
    for (const r of PLACE_REGIONS) expect(placesOf(r).length, r).toBeGreaterThan(0);
    const keys = PLACES.map((p) => `${p.region}/${p.name}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('finds a place however it is typed', () => {
    expect(findPlaces('koson')[0]).toEqual({ region: 'Qashqadaryo', name: 'Koson tumani' });
    expect(findPlaces("mirzo ulug'bek")[0]?.name).toBe('Mirzo Ulug‘bek tumani');
    expect(findPlaces('nukus').map((p) => p.name)).toContain('Nukus shahri');
    expect(findPlaces('buxoro')[0]).toMatchObject({ region: 'Buxoro', n: placesOf('Buxoro').length });
    expect(findPlaces('  ')).toEqual([]);
    expect(findPlaces('zzz')).toEqual([]);
  });
});
