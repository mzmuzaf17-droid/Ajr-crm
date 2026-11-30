import { describe, expect, it } from 'vitest';
import { scrubEvent, scrubText } from './sentry-scrub';

describe('sentry scrubbing (Q-13)', () => {
  it('removes phone numbers', () => expect(scrubText('lead +998 90 123 45 67 failed')).toBe('lead [phone] failed'));
  it('drops user, cookies, bodies and auth headers', () => {
    const e = scrubEvent({ user: { id: 'x' }, request: { cookies: 'a', data: '{}', headers: { cookie: 'c', 'x-ajr-token': 't', accept: '*/*' } } });
    expect(e).toEqual({ request: { headers: { accept: '*/*' } } });
  });
});
