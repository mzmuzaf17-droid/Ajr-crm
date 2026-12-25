import { describe, expect, it } from 'vitest';
import { flatten, parseApplication } from './parse';

describe('parseApplication (spec 8.1)', () => {
  it('maps Tilda form fields', () => {
    const p = parseApplication({
      Name: 'Gulnora',
      Phone: '+998 90 123 45 67',
      tranid: '123:456',
      utm_source: 'ig',
      yosh: '34',
      formid: 'f1',
    });
    expect(p).toMatchObject({
      name: 'Gulnora',
      phone: '+998 90 123 45 67',
      externalId: '123:456',
      utm: { utm_source: 'ig' },
      answers: { yosh: '34' },
      isTest: false,
    });
  });
  it('Tilda connection test without phone is a test request (AC-18)', () => {
    expect(parseApplication({ test: 'test' }).isTest).toBe(true);
  });
  it('flattens Meta field_data from Zapier/Make', () => {
    const raw = flatten({
      leadgen_id: '987',
      field_data: [
        { name: 'phone_number', values: ['901234567'] },
        { name: 'full_name', values: ['Ali'] },
      ],
    });
    const p = parseApplication(raw);
    expect(p).toMatchObject({ phone: '901234567', name: 'Ali', externalId: '987' });
  });
  it('takes the number of the application, never the number of the form (18.5)', () => {
    const id = (raw: Record<string, string>) => parseApplication({ phone: '901234567', ...raw }).externalId;
    expect(id({ leadgen_id: '12' })).toBe('12');
    expect(id({ lead_id: 'A-7' })).toBe('A-7');
    expect(id(flatten({ update_id: 5012, message: { contact: { phone_number: '901234567' } } }))).toBe('5012');
    // A bare `id` is Facebook's only next to its other fields. Alone it may be the form's, or the client's own (a chat
    // bot, a phone): the same with every application, and the client who comes back would be ignored.
    expect(id({ id: '1234567890123456', form_id: '77' })).toBe('1234567890123456');
    expect(id({ id: 'l:1234567890123456', created_time: '2026-12-25T18:00:00+0000' })).toBe('l:1234567890123456');
    for (const own of ['form1', '42', '998970000011', '1234567890123456', '4b8f6c1e-0d3a-4c55-9a57-0f6e2b1d7c11'])
      expect(id({ id: own })).toBeNull();
    expect(id({ id: '42', form_id: '77' })).toBeNull();
    // Too long to be compared whole: no number is safer than half of one.
    expect(id({ lead_id: 'x'.repeat(201) })).toBeNull();
    expect(id({ id: '42', tranid: '9:1' })).toBe('9:1');
  });
  it('fields that change with every click are not answers (18.5)', () => {
    const answers = { yosh: '34', timestamp: '1', 'g-recaptcha-response': 'x', created_time: 'y' };
    expect(parseApplication({ phone: '901234567', ...answers }).answers).toEqual({ yosh: '34' });
  });
  it('maps region, address and note', () => {
    expect(
      parseApplication({
        name: 'A',
        phone: '901234567',
        viloyat: 'Samarqand',
        manzil: 'Registon 1',
        izoh: 'kechqurun',
      }),
    ).toMatchObject({
      region: 'Samarqand',
      address: 'Registon 1',
      note: 'kechqurun',
    });
  });
  it('reads a Telegram contact message', () => {
    const p = parseApplication(
      flatten({
        update_id: 1,
        message: { contact: { phone_number: '+998901112233', first_name: 'Ali', last_name: 'Valiyev' } },
      }),
    );
    expect(p).toMatchObject({ phone: '+998901112233', name: 'Ali Valiyev', isTest: false });
  });
});
