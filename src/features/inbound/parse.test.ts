import { describe, expect, it } from 'vitest';
import { flatten, parseApplication } from './parse';

describe('parseApplication (spec 8.1)', () => {
  it('maps Tilda form fields', () => {
    const p = parseApplication({ Name: 'Gulnora', Phone: '+998 90 123 45 67', tranid: '123:456', utm_source: 'ig', yosh: '34', formid: 'f1' });
    expect(p).toMatchObject({ name: 'Gulnora', phone: '+998 90 123 45 67', externalId: '123:456', utm: { utm_source: 'ig' }, answers: { yosh: '34' }, isTest: false });
  });
  it('Tilda connection test without phone is a test request (AC-18)', () => {
    expect(parseApplication({ test: 'test' }).isTest).toBe(true);
  });
  it('flattens Meta field_data from Zapier/Make', () => {
    const raw = flatten({ leadgen_id: '987', field_data: [{ name: 'phone_number', values: ['901234567'] }, { name: 'full_name', values: ['Ali'] }] });
    const p = parseApplication(raw);
    expect(p).toMatchObject({ phone: '901234567', name: 'Ali', externalId: '987' });
  });
});
