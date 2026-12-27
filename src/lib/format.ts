/** Formatting rules (docs/ui.md 7). Everything is shown in Asia/Tashkent (UTC+5, no DST). */
export const TZ = 'Asia/Tashkent';

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

/** 760 000 so'm */
export function money(n: number | null | undefined): string {
  const v = Math.round(Number(n ?? 0));
  const s = String(Math.abs(v)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${v < 0 ? '−' : ''}${s} so‘m`;
}

/** Typing helper for money inputs: keeps digits only and groups them, "40000000" → "40 000 000". */
export function groupDigits(v: string): string {
  return v.replace(/\D/g, '').replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function number(n: number | null | undefined): string {
  return String(Math.round(Number(n ?? 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Local (Tashkent) parts of an instant. */
export function local(d: Date | string): { y: number; m: number; d: number; hh: number; mm: number } {
  const t = new Date(new Date(d).getTime() + 5 * 3600_000);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), hh: t.getUTCHours(), mm: t.getUTCMinutes() };
}

const pad = (n: number) => String(n).padStart(2, '0');

export function time(d: Date | string): string {
  const l = local(d);
  return `${pad(l.hh)}:${pad(l.mm)}`;
}

function dayIndex(d: Date | string): number {
  const l = local(d);
  return Math.floor(Date.UTC(l.y, l.m, l.d) / 86400_000);
}

/** "bugun 14:30", "ertaga 10:00", "kecha 16:00", "29-noyabr, 17:20" */
export function when(d: Date | string | null | undefined, now: Date = new Date()): string {
  if (!d) return '—';
  const diff = dayIndex(d) - dayIndex(now);
  if (diff === 0) return `bugun ${time(d)}`;
  if (diff === 1) return `ertaga ${time(d)}`;
  if (diff === -1) return `kecha ${time(d)}`;
  return `${date(d)}, ${time(d)}`;
}

/** "29-noyabr" */
export function date(d: Date | string): string {
  const l = local(d);
  return `${l.d}-${MONTHS[l.m]}`;
}

/** "12 daq", "2 soat", "3 kun" */
export function duration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} daq`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} soat`;
  return `${Math.floor(m / 1440)} kun`;
}

export function minutesSince(d: Date | string, now: Date = new Date()): number {
  return (now.getTime() - new Date(d).getTime()) / 60000;
}

export function pct(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((100 * part) / whole)}%` : '—';
}

/** ISO date (YYYY-MM-DD) of the local day. */
export function localDateISO(d: Date | string = new Date()): string {
  const l = local(d);
  return `${l.y}-${pad(l.m + 1)}-${pad(l.d)}`;
}

/** Local date + "HH:MM" in Tashkent -> instant. */
export function fromLocal(dateISO: string, hhmm: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number) as [number, number, number];
  const [hh, mm] = hhmm.split(':').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, d, hh - 5, mm));
}

export function initials(name: string | null | undefined): string {
  const parts = (name ?? '')
    .replace(/[^\p{L}\s]/gu, '')
    .trim()
    .split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export type DueTone = 'overdue' | 'today' | 'later' | 'none';

/** Kanban due chip colour: red when late, amber later today (Tashkent), grey after that. */
export function dueTone(d: Date | string | null | undefined, now: Date = new Date()): DueTone {
  if (!d) return 'none';
  if (new Date(d).getTime() < now.getTime()) return 'overdue';
  return dayIndex(d) === dayIndex(now) ? 'today' : 'later';
}

/** One short line from a note: whitespace collapsed, cut with "…". */
export function oneLine(s: string | null | undefined, max = 120): string | null {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Compact due label for narrow cards: "14:30" today, "kecha", "ertaga", else "7-dek". */
export function shortWhen(d: Date | string, now: Date = new Date()): string {
  const diff = dayIndex(d) - dayIndex(now);
  if (diff === 0) return time(d);
  if (diff === -1) return 'kecha';
  if (diff === 1) return 'ertaga';
  const l = local(d);
  return `${l.d}-${MONTHS[l.m]!.slice(0, 3)}`;
}

/** Always the day and the time: "24-dek, 07:47" (kanban card). */
export function dayTime(d: Date | string): string {
  const l = local(d);
  return `${l.d}-${MONTHS[l.m]!.slice(0, 3)}, ${time(d)}`;
}

/** The time in the "Chat" list: "10:21" today, "Kecha, 16:40", else "6-dekabr". */
export function chatWhen(d: Date | string, now: Date = new Date()): string {
  const diff = dayIndex(d) - dayIndex(now);
  if (diff === 0) return time(d);
  return diff === -1 ? `Kecha, ${time(d)}` : date(d);
}

/** Hues of the initials; globals.css mixes them down to a quiet tint. No red: on a client it would look like "Atkaz" or "late". */
export const FACES = ['#2563eb', '#7c3aed', '#be185d', '#0f766e', '#52637a', '#4f46e5', '#0e7490', '#047857'];

/** One name always has one hue. */
export function faceColor(name: string | null | undefined): string {
  const key = (name ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  let sum = 0;
  for (const ch of key) sum = (sum * 31 + ch.codePointAt(0)!) >>> 0;
  return FACES[sum % FACES.length]!;
}

/** The circle with the initials: a light tint and words of the same hue, so a full board stays calm. */
export function faceStyle(name: string | null | undefined): { background: string; color: string } {
  const hue = faceColor(name);
  return {
    background: `color-mix(in srgb, ${hue} var(--face-mix), var(--face-base))`,
    color: `color-mix(in srgb, ${hue} var(--face-ink), var(--foreground))`,
  };
}
