import { expect, it } from 'vitest';
import { dueCursor, taskLeadHref } from './links';

it('keeps the place in the calls in the address', () => {
  const href = taskLeadHref('7b93c81d-1115-4a57-b1f9-980b326aba5e', '2026-12-23T10:00:00+05:00');
  const url = new URL(href, 'http://x');
  expect(url.pathname).toBe('/lid/7b93c81d-1115-4a57-b1f9-980b326aba5e');
  expect(url.searchParams.get('from')).toBe('vazifalar');
  expect(dueCursor(url.searchParams.get('due')!)).toBe('2026-12-23T05:00:00.000Z');
});

it('ignores a broken place', () => {
  for (const bad of [undefined, '', 'kecha', '2026-12-23', ['2026-12-23T05:00:00Z', 'x']])
    expect(dueCursor(bad)).toBeNull();
});
