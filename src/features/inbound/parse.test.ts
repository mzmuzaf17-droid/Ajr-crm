import { describe, expect, it } from 'vitest';
import { flatten, parseApplication, readBody } from './parse';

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
    expect(parseApplication({ test: 'test' })).toMatchObject({ isTest: true, noPhone: null });
    expect(parseApplication({})).toMatchObject({ isTest: true, noPhone: null });
    expect(parseApplication({ token: 't', formid: 'f1', formname: 'Sedana', utm_source: 'ig', name: ' ' }).isTest).toBe(
      true,
    );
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
  it('an application without a phone we know is not a test: it says which fields came, never the answers (18.3)', () => {
    const p = parseApplication({
      ism: 'Ali',
      telefon_raqamingiz: '+998901112233',
      formid: 'f1',
      utm_source: 'fb',
      izoh: '',
    });
    expect(p).toMatchObject({
      phone: null,
      isTest: false,
      noPhone: { empty: false },
      fields: ['ism', 'telefon_raqamingiz'],
    });
    expect(JSON.stringify(p.fields)).not.toContain('901112233');
    const fb = parseApplication(flatten({ field_data: [{ name: 'raqam', values: ['901112233'] }], leadgen_id: '7' }));
    expect(fb).toMatchObject({ isTest: false, noPhone: { empty: false }, fields: ['raqam', 'leadgen_id'] });
  });
  it('a phone field that came empty is told apart from one with an unknown name', () => {
    expect(parseApplication({ name: 'Ali', phone: '  ' })).toMatchObject({
      noPhone: { empty: true },
      fields: ['name'],
    });
    expect(parseApplication({ name: 'Ali', phone: '901112233' }).noPhone).toBeNull();
  });
  it('a field name that looks like an answer is not repeated', () => {
    const p = parseApplication({
      ism: 'Ali',
      '{"phone":" 998901112233"': 'x',
      '90 111 22 33': 'ha',
      'savol\nqand': 'ha',
    });
    expect(p.fields).toEqual(['ism', '(noaniq nom)', '(noaniq nom)', '(noaniq nom)']);
  });
  it('at most 20 field names of 60 characters are repeated', () => {
    const many = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${i}-savol ${'x'.repeat(100)}`, 'ha']));
    const { fields } = parseApplication(many);
    expect(fields).toHaveLength(20);
    expect(Math.max(...fields.map((f) => f.length))).toBe(60);
  });
  it('an ordinary Telegram message is not an application: an error would make Telegram send it for ever', () => {
    const p = parseApplication(flatten({ update_id: 5, message: { text: '/start', chat: { id: 1 } } }));
    expect(p).toMatchObject({ isTest: true, noPhone: null });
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

describe('what is kept of an application that failed (18.3)', () => {
  const phones = (raw: Record<string, string>) => parseApplication(raw).phones;
  it('values that are a phone, with the name of their field', () => {
    expect(
      phones({
        ism: 'Ali',
        telefon_raqamingiz: '+998 90 111-22-33',
        ikkinchi: '(90) 111.22.33',
        chet: '+7 916 123-45-67',
      }),
    ).toEqual([
      { field: 'telefon_raqamingiz', value: '+998 90 111 22 33' },
      { field: 'ikkinchi', value: '+998 90 111 22 33' },
      { field: 'chet', value: '+7 916 123-45-67' },
    ]);
  });
  it('a full number inside a text: only the number, never the text around it', () => {
    expect(phones({ savol: 'Qandim bor, tel +998 90 111 22 33 ga yozing' })).toEqual([
      { field: 'savol', value: '+998 90 111 22 33' },
    ]);
  });
  it.each([
    '8 90 111 22 33',
    '8(90)111-22-33',
    '0901112233',
    '0998901112233',
    '00998901112233',
    '998901112233',
    '901112233 (Ali)',
    'tel: 90-111-22-33',
    '90-111-22-33, 91-222-33-44',
    'Yoshim 45, raqam 998 90 111 22 33',
  ])('"%s" is a phone: written the way people write it', (value) => {
    expect(phones({ savol: value })).toEqual([{ field: 'savol', value: '+998 90 111 22 33' }]);
  });
  it.each([
    ['an answer', 'Ha, qandli diabet'],
    ['a short number among other numbers', 'bosim 160 100, 90 111 22 33'],
    ['numbers in an answer', 'bosim 120 80, yosh 54, 1 500 000'],
    ['blood sugar of three days', '10.5 12.4 9.8'],
    ['blood sugar in whole numbers', '120 130 140'],
    ['blood pressure', '160-100 140-90'],
    ['a personal number', '31205901234567'],
    ['a date', '12.05.1990'],
    ['a date without dots', '12051990'],
    ['a long number', '1234567890123456'],
  ])('%s is not a phone', (_, value) => {
    expect(phones({ savol: value })).toEqual([]);
  });
  it('service numbers are not phones; the names of all fields are kept', () => {
    const p = parseApplication({
      name: 'Ali',
      update_id: '901112233',
      lead_id: '901112233',
      id: '901112233',
      kasallik: 'x',
    });
    expect(p.phones).toEqual([]);
    expect(p.fields).toEqual(['name', 'update_id', 'lead_id', 'id', 'kasallik']);
    expect(parseApplication({ name: 'Ali', phone: '90 12' }).fields).toEqual(['name', 'phone']);
  });
  it('a phone typed to the Telegram bot as a text is an application, other texts are not', () => {
    const typed = (text: string) =>
      parseApplication(flatten({ update_id: 5, message: { text, chat: { id: 901112233 } } }));
    expect(typed('Ali 90 111 22 33')).toMatchObject({
      isTest: false,
      note: 'Ali 90 111 22 33',
      phones: [{ field: 'izoh', value: '+998 90 111 22 33' }],
    });
    expect(typed('Narxi 150 000 mi?').isTest).toBe(true);
    // A number from abroad next to a name: never turned into somebody's Uzbek number, and not lost.
    for (const [text, value] of [
      ['+992 901112233 Ali', '+992 901112233'],
      ['Tel +996 555 123 456', '+996 555 123 456'],
      ['+7 916 123 45 67 Ali', '+7 916 123 45 67'],
      ['8 916 123 45 67 Ali', '+7 916 123 45 67'],
    ] as const)
      expect(typed(text)).toMatchObject({ isTest: false, phones: [{ field: 'izoh', value }] });
    const photo = (message: object) => parseApplication(flatten({ update_id: 6, message }));
    expect(photo({ caption: 'Ali 90 111 22 33', photo: [{ file_id: 'x' }] })).toMatchObject({
      isTest: false,
      note: 'Ali 90 111 22 33',
      phones: [{ field: 'izoh', value: '+998 90 111 22 33' }],
    });
    // Telegram's own numbers and the bot's own text are nobody's phone.
    const id = { id: 901112233, first_name: 'Ali' };
    expect(photo({ message_id: 901112233, from: id, chat: id, photo: [{ file_size: 901112233 }] })).toMatchObject({
      isTest: true,
      note: null,
      phones: [],
    });
    const button = { id: '1', from: id, message: { text: 'Aloqa: +998 71 200 00 00', chat: id }, data: 'narx' };
    expect(parseApplication(flatten({ update_id: 7, callback_query: button }))).toMatchObject({
      isTest: true,
      phones: [],
    });
    const form = parseApplication({ update_id: '5', ism: 'Ali', telefon_raqamingiz: '+998901112233' });
    expect(form).toMatchObject({ isTest: false, noPhone: { empty: false } });
  });
});

it('what the database would refuse is cut: a name over 100 letters, half an emoji, a zero byte', () => {
  const p = parseApplication({ name: `${'x'.repeat(99)}😀😀`, phone: '901112233', note: 'a\u0000b' });
  expect(p.name).toBe('x'.repeat(99));
  expect(p.note).toBe('ab');
  // The name of a question never changes: refused once, every application of that form would be lost.
  const q = parseApplication({
    [`${'s'.repeat(59)}😀`]: 'x',
    'a\u0000b': 'x',
    lead_id: 'l\u00001',
    yarim: '\ud83d x',
    ism: '\ud83d Ali',
  });
  expect(q.fields.join('')).toBe(q.fields.join('').toWellFormed());
  expect(JSON.stringify({ ...q, answers: null })).not.toMatch(/\\u0000|\\ud83d/);
  expect(q).toMatchObject({ externalId: 'l1', name: 'Ali' });
});

describe('readBody', () => {
  const json = JSON.stringify({ name: 'Ali', phone: '+998901112233', page: 'https://s.uz/?utm=ig' });
  it.each(['application/json', 'Application/JSON', 'text/plain', 'application/x-www-form-urlencoded', ''])(
    'JSON is read as JSON whatever the header says: "%s"',
    (type) => {
      expect(readBody(` ${json}`, type)).toMatchObject({ name: 'Ali', phone: '+998901112233' });
    },
  );
  it('a long empty body does not stop the server for everybody: it is read before the token is checked', () => {
    const t = performance.now();
    expect(() => readBody(`${' '.repeat(65_000)}!`, 'text/plain')).toThrow();
    expect(performance.now() - t).toBeLessThan(100);
  });
  it('a form stays a form; a broken body or one that is not an object is an error, not a connection test', () => {
    expect(readBody('name=Ali&phone=901112233', 'application/x-www-form-urlencoded')).toEqual({
      name: 'Ali',
      phone: '901112233',
    });
    expect(readBody('', 'application/json')).toEqual({});
    expect(() => readBody('{"name":', 'text/plain')).toThrow();
    // Neither JSON nor a form: an application nobody can read must not pass for a connection test.
    expect(() => readBody('Ali 901112233', 'text/plain')).toThrow();
    expect(() => readBody('<lead><phone>901112233</phone></lead>', 'application/xml')).toThrow();
    expect(() => readBody(encodeURIComponent(json), 'application/x-www-form-urlencoded')).toThrow();
    expect(readBody('', 'text/plain')).toEqual({});
    expect(readBody('test', 'application/x-www-form-urlencoded')).toEqual({ test: '' });
    expect(() => readBody(JSON.stringify(json), 'application/json')).toThrow();
  });
});
