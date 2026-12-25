import { formatPhone } from '@/lib/phone';

/** Field mapping for inbound applications (spec 8.1). Pure: unit-tested. */
export interface ParsedApplication {
  name: string | null;
  phone: string | null;
  product: string | null;
  region: string | null;
  address: string | null;
  note: string | null;
  externalId: string | null;
  utm: Record<string, string>;
  answers: Record<string, string>;
  token: string | null;
  /** The body holds nothing but service fields: somebody checks the connection. */
  isTest: boolean;
  /** Names of the filled fields, without the answers: they may be about health. */
  fields: string[];
  /** Phones found in fields we do not know: with them the ROP can save an application that failed (18.3). */
  phones: { field: string; value: string }[];
  /** Data came without a phone: the client would be lost silently, so the sender is told (18.3). */
  noPhone: { empty: boolean } | null;
}

const NAME = ['name', 'Name', 'ism', 'Ism', 'full_name', 'fio', 'first_name'];
const PHONE = ['phone', 'Phone', 'telefon', 'Telefon', 'phone_number', 'tel'];
const PRODUCT = ['product', 'Product', 'mahsulot', 'Mahsulot'];
const REGION = ['region', 'viloyat', 'Viloyat', 'city', 'shahar'];
const ADDRESS = ['address', 'manzil', 'Manzil'];
const NOTE = ['note', 'comment', 'izoh', 'Izoh', 'message'];
const EXTERNAL = ['tranid', 'leadgen_id', 'lead_id', 'update_id'];
/** Facebook's own names next to a bare `id`; without them the `id` may be the form's or the client's, always the same. */
const FACEBOOK = ['form_id', 'ad_id', 'created_time'];
const SKIP = new Set([
  'token',
  'formid',
  'formname',
  'test',
  'COOKIES',
  'referer',
  'timestamp',
  'g-recaptcha-response',
  'created_time',
]);

const HALF = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g;
/** Cut to what the database takes: no half of an emoji, no zero bytes. */
const cut = (s: string | null, max: number) => s?.replaceAll('\0', '').slice(0, max).replace(HALF, '').trim() || null;

/** Nine digits that begin with an Uzbek operator or city code: other numbers in an answer may be about health. */
const LOCAL = String.raw`((?:20|33|5[05]|6[1-79]|7\d|8[078]|9\d)(?:[-() .]{0,3}\d){7})(?!\d)`;
const FULL = new RegExp(String.raw`(?<!\d)0{0,2}998[-() .]{0,3}${LOCAL}`);
// Not the end of a number from abroad: "+992 901112233" would become somebody else's phone.
const SHORT = new RegExp(String.raw`(?<!\d|\+\d{0,3}[-() .]{0,3})(?:[08][-() .]{0,3})?${LOCAL}`, 'g');
const ABROAD = /^\+[-() .\d]{7,25}$/;
const ABROAD_IN_TEXT = /\+(?!\s*998)\d(?:[-() .]{0,3}\d){6,14}(?!\d)/;
/** The way it is written in Russia: 8 916 ... */
const RUSSIAN = /(?<!\d)8[-() .]{0,3}(9\d\d(?:[-() .]{0,3}\d){7})(?!\d)/;
const digits = (s: string) => s.replace(/\D/g, '');

/**
 * The phone in an answer, never the text around it. Without 998 it counts when the answer has no other numbers, or in a
 * note, which is kept as a whole anyway.
 */
function phoneIn(value: string, note: boolean): string | null {
  const v = value.trim();
  const abroad = ABROAD.test(v) && digits(v).length >= 7 && digits(v).length <= 15 ? v : null;
  if (abroad && !/^\+\s*998/.test(v)) return abroad;
  const local = FULL.exec(v)?.[1] ?? (note || !/\d/.test(v.replace(SHORT, '')) ? [...v.matchAll(SHORT)][0]?.[1] : null);
  if (local) return formatPhone(`+998${digits(local)}`);
  if (abroad || !note) return abroad;
  const russian = RUSSIAN.exec(v)?.[1];
  return ABROAD_IN_TEXT.exec(v)?.[0] ?? (russian ? `+7 ${russian}` : null);
}

function pick(o: Record<string, string>, keys: string[]): string | null {
  for (const k of keys) {
    const v = o[k];
    if (v !== undefined && String(v).trim() !== '') return String(v).trim();
  }
  return null;
}

export function flatten(input: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!input || typeof input !== 'object') return out;
  // Meta Lead Ads via Zapier/Make: field_data: [{ name, values: [] }]
  const fd = (input as { field_data?: unknown }).field_data;
  if (Array.isArray(fd)) {
    for (const f of fd) {
      if (f && typeof f === 'object' && 'name' in f) {
        const v = (f as { values?: unknown[] }).values;
        out[String((f as { name: unknown }).name)] = Array.isArray(v) ? v.map(String).join(', ') : '';
      }
    }
  }
  // Telegram Bot API update with a shared contact: { message: { contact: { phone_number, first_name }, text } }
  const msg = (
    input as {
      message?: {
        contact?: { phone_number?: unknown; first_name?: unknown; last_name?: unknown };
        text?: unknown;
        caption?: unknown;
      };
    }
  ).message;
  const telegram = 'update_id' in input;
  if (msg && typeof msg === 'object') {
    if (msg.contact) {
      out.phone = String(msg.contact.phone_number ?? '');
      out.name = [msg.contact.first_name, msg.contact.last_name].filter(Boolean).map(String).join(' ');
    }
    // Without a contact too: the client may type the phone to the bot.
    const typed = msg.text ?? msg.caption;
    if ((msg.contact || telegram) && typeof typed === 'string') out.note = typed;
  }
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    if (k === 'field_data' || (k === 'message' && out.phone)) continue;
    if (v === null || v === undefined) continue;
    // The rest of a Telegram update: its ids look like phones, and the bot's own text may hold the phone of the shop.
    if (telegram && typeof v === 'object') continue;
    out[k] = typeof v === 'object' ? JSON.stringify(v) : String(v);
  }
  return out;
}

/**
 * The body as flat fields. JSON is known by how it looks as well: a site that sends it without the right header would
 * get "connection test" and lose the client. Throws when it is broken.
 */
export function readBody(text: string, type: string): Record<string, string> {
  if (!type.toLowerCase().includes('application/json') && !/^\s*["[{]/.test(text)) {
    // Plain text, XML or a form encoded twice: its phone would be lost as a field name.
    if (/^\s*</.test(text) || !(text.includes('=') || /^\w*$/.test(text.trim()))) throw new Error('not a form');
    return Object.fromEntries(new URLSearchParams(text));
  }
  const body: unknown = JSON.parse(text.trim() || '{}');
  if (!body || typeof body !== 'object') throw new Error('not an object');
  return flatten(body);
}

/** A broken body can turn an answer or a phone into a "name": those are not repeated. */
const fieldName = (k: string) => (/[{}"\r\n]|\d(\D{0,2}\d){6}/.test(k) ? null : cut(k, 60)) ?? '(noaniq nom)';

export function parseApplication(raw: Record<string, string>): ParsedApplication {
  const utm: Record<string, string> = {};
  const answers: Record<string, string> = {};
  const used = new Set([...NAME, ...PHONE, ...PRODUCT, ...REGION, ...ADDRESS, ...NOTE, ...EXTERNAL, 'id']);
  for (const [k, v] of Object.entries(raw)) {
    if (k.startsWith('utm_')) utm[k] = v.slice(0, 200);
    else if (!used.has(k) && !SKIP.has(k)) answers[k.slice(0, 100)] = v.slice(0, 1000);
  }
  const phone = pick(raw, PHONE);
  const phones = Object.entries(raw).flatMap(([k, v]) => {
    const note = NOTE.includes(k);
    const value = (used.has(k) && !note) || SKIP.has(k) || k.startsWith('utm_') ? null : phoneIn(v, note);
    return value ? [{ field: note ? 'izoh' : fieldName(k), value }] : [];
  });
  const fields = Object.keys(raw).filter((k) => !SKIP.has(k) && !k.startsWith('utm_') && raw[k]!.trim() !== '');
  // Telegram's updates without any phone ("/start"): after an error Telegram would send the same one again and again.
  const isTest = !phone && (fields.length === 0 || ('update_id' in raw && phones.length === 0));
  const id = pick(raw, FACEBOOK) ? pick(raw, ['id']) : null;
  const number = cut(pick(raw, EXTERNAL) ?? (id && /^(l:)?\d{15,}$/.test(id) ? id : null), 201);
  return {
    name: cut(pick(raw, NAME), 100),
    phone: cut(phone, 40),
    product: cut(pick(raw, PRODUCT), 120),
    region: cut(pick(raw, REGION), 100),
    address: cut(pick(raw, ADDRESS), 300),
    note: cut(pick(raw, NOTE), 1000),
    externalId: number && number.length <= 200 ? number : null,
    utm,
    answers,
    token: raw.token ?? null,
    isTest,
    fields: fields.slice(0, 20).map(fieldName),
    phones: phones.slice(0, 5),
    noPhone: phone || isTest ? null : { empty: PHONE.some((k) => k in raw) },
  };
}
