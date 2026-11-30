import { describe, expect, it } from 'vitest';
import { searchTerms } from './search';

describe('global search terms (S23, AC-152)', () => {
  it('a name', () => expect(searchTerms('  Bekzod ')).toEqual({ name: 'Bekzod', phone: null, last4: null }));
  it('a full phone in any form', () => expect(searchTerms('+998 99 700-13-79')).toEqual({ name: null, phone: '+998 99 700-13-79', last4: null }));
  it('the last four digits', () => expect(searchTerms('1379')).toEqual({ name: null, phone: null, last4: '1379' }));
  it('too short or other digit counts find nothing', () => {
    expect(searchTerms('a')).toBeNull();
    expect(searchTerms('12345')).toBeNull();
  });
});
