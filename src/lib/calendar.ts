/** Calendar helpers on plain YYYY-MM-DD days and "HH:MM" times (Asia/Tashkent local values; U21). Pure. */

export const MONTHS = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
];
const MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
/** Monday first, as in Uzbekistan. */
export const WEEKDAYS = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
export const WEEKDAYS_LONG = ['dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba'];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const pad = (n: number) => String(n).padStart(2, '0');

export function addDays(day: string, n: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/** Same day `n` months later; a day the month does not have becomes its last day (31 Jan + 1 → 28 Feb). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return iso(first);
}

/** 0 = Monday … 6 = Sunday. */
export function weekday(day: string): number {
  return (utc(day).getUTCDay() + 6) % 7;
}

/** Weeks (Monday first) covering the month; `month` is 0-based. */
export function monthGrid(year: number, month: number): string[][] {
  const first = iso(new Date(Date.UTC(year, month, 1)));
  const last = iso(new Date(Date.UTC(year, month + 1, 0)));
  const weeks: string[][] = [];
  for (let w = addDays(first, -weekday(first)); w <= last; w = addDays(w, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  }
  return weeks;
}

/** "18-dek, juma". */
export function dayLabel(day: string): string {
  const [, m, d] = day.split('-').map(Number) as [number, number, number];
  return `${d}-${MONTHS_SHORT[m - 1]}, ${WEEKDAYS_LONG[weekday(day)]}`;
}

/** Days in few words: "18-dek", "1–18-dek", "28-noy – 3-dek". */
export function rangeLabel(from: string, to: string): string {
  const [, m1, d1] = from.split('-').map(Number) as [number, number, number];
  const [, m2, d2] = to.split('-').map(Number) as [number, number, number];
  const end = `${d2}-${MONTHS_SHORT[m2 - 1]}`;
  if (from === to) return end;
  return from.slice(0, 7) === to.slice(0, 7) ? `${d1}–${end}` : `${d1}-${MONTHS_SHORT[m1 - 1]} – ${end}`;
}

/** "18-dekabr 2026, juma" for screen readers. */
export function dayLabelLong(day: string): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return `${d}-${MONTHS[m - 1]!.toLowerCase()} ${y}, ${WEEKDAYS_LONG[weekday(day)]}`;
}

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const fromMin = (m: number) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** A typed time in 24-hour form: "14:30", "1430", "9:5", "9", "09.15" → "HH:MM"; anything else → null. */
export function parseTime(raw: string): string | null {
  const s = raw.trim().replace(/[.,\-\s]/g, ':');
  let h: number, m: number;
  const parts = /^(\d{1,2})(?::(\d{1,2}))?$/.exec(s);
  if (parts) {
    h = Number(parts[1]);
    m = parts[2] === undefined ? 0 : Number(parts[2]);
  } else if (/^\d{3,4}$/.test(s)) {
    h = Number(s.slice(0, s.length - 2));
    m = Number(s.slice(-2));
  } else return null;
  if (h > 23 || m > 59) return null;
  return `${pad(h)}:${pad(m)}`;
}

/** Next (or previous) quarter hour, kept within 00:00–23:45. */
export function stepTime(t: string, by: 15 | -15): string {
  const cur = toMin(t);
  const next = by > 0 ? Math.floor(cur / 15) * 15 + 15 : Math.ceil(cur / 15) * 15 - 15;
  return fromMin(Math.min(23 * 60 + 45, Math.max(0, next)));
}

/** HH:MM every `step` minutes from `start` (inclusive) to `end` (exclusive). */
export function timeSlots(start: string, end: string, step = 15): string[] {
  const out: string[] = [];
  for (let m = toMin(start); m < toMin(end); m += step) out.push(fromMin(m));
  return out;
}
