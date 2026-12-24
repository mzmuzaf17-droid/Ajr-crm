import { describe, expect, it } from 'vitest';
import { pageHref } from './page-href';

const here = 'https://crm.example/lidlar?etap=new';

describe('pageHref', () => {
  it('gives the address of another page, without the anchor', () => {
    expect(pageHref('/lid/1?etap=new', here)).toBe('/lid/1?etap=new');
    expect(pageHref('https://crm.example/analitika?davr=oy#jadval', here)).toBe('/analitika?davr=oy');
    expect(pageHref('/lidlar', here)).toBe('/lidlar');
  });
  it('skips calls, files, other sites and the page that is open', () => {
    for (const href of [
      'tel:+998901234567',
      'sip:101',
      '/api/eksport?q=a',
      'https://other.example/',
      '/lidlar?etap=new#x',
      'http://[',
    ])
      expect(pageHref(href, here)).toBeNull();
  });
});
