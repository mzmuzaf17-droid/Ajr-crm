/**
 * The talk on the client card (U31): who wrote, "@" mentions, answers and what each filter shows.
 * Pure functions, shared by the server (feed.ts) and the screen.
 */
import { plain } from '@/lib/places';
import type { Role } from '@/lib/labels';

export interface StaffRow {
  id: string;
  name: string;
  role: Role;
  /** the ROP of an operator's room */
  rop: string | null;
  my_room: boolean;
}

export interface Colleague {
  id: string;
  /** first name */
  name: string;
  /** what stands after "@": the first name; with the ROP when two people share it */
  tag: string;
  /** "ROP", "ROP Dilnoza", "Admin" */
  sub: string;
  ropName: string | null;
  mine: boolean;
}

export const firstName = (full: string) => full.trim().split(/\s+/)[0] || '?';

export function subOf(p: { role: Role; rop: string | null }): string {
  if (p.role === 'rop') return 'ROP';
  if (p.role === 'admin') return 'Admin';
  if (p.role === 'logistics') return 'Logistika';
  return p.rop ? `ROP ${firstName(p.rop)}` : 'Operator';
}

/** Everyone who can be mentioned, with a tag that points at one person only. */
export function colleagues(rows: StaffRow[]): Colleague[] {
  const base = rows.map((r) => ({ row: r, name: firstName(r.name), sub: subOf(r) }));
  const twice = (key: (b: (typeof base)[number]) => string) => {
    const seen = new Map<string, number>();
    for (const b of base) seen.set(key(b), (seen.get(key(b)) ?? 0) + 1);
    return (b: (typeof base)[number]) => (seen.get(key(b)) ?? 0) > 1;
  };
  const sameName = twice((b) => plain(b.name));
  const sameBoth = twice((b) => `${plain(b.name)}/${b.sub}`);
  const sameFull = twice((b) => `${plain(b.row.name)}/${b.sub}`);
  return base.map((b) => ({
    id: b.row.id,
    name: b.name,
    tag: !sameName(b)
      ? b.name
      : !sameBoth(b)
        ? `${b.name} (${b.sub})`
        : !sameFull(b)
          ? b.row.name
          : `${b.row.name} (${b.sub})`,
    sub: b.sub,
    ropName: b.row.rop ? firstName(b.row.rop) : null,
    mine: b.row.my_room,
  }));
}

/** The "@…" being typed right before the caret, or null. */
export function atQuery(text: string, caret: number): string | null {
  const m = /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, caret));
  return m ? m[1]! : null;
}

/** People for the "@" list: the name first, then the ROP's name; my own room before the others. */
export function matchColleagues(list: Colleague[], query: string): Colleague[] {
  const q = plain(query);
  const near = (c: Colleague) =>
    plain(c.name).startsWith(q) ? 0 : c.ropName && plain(c.ropName).startsWith(q) ? 1 : 9;
  return list
    .map((c, i) => ({ c, i, n: near(c) }))
    .filter((x) => x.n < 9)
    .sort((a, b) => a.n - b.n || Number(b.c.mine) - Number(a.c.mine) || a.i - b.i)
    .map((x) => x.c);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const END = "(?![\\p{L}\\p{N}‘’ʻʼ'])";
const has = (text: string, tag: string) => new RegExp(`@${escape(tag)}${END}`, 'u').test(text);

/** Who the text really mentions. */
export function mentionsIn(text: string, list: Colleague[]): { id: string; tag: string }[] {
  // "@Asadullo (ROP X)" also contains "@Asadullo": the longest tag at a place wins.
  let rest = text;
  const out: { id: string; tag: string }[] = [];
  for (const c of [...list].sort((a, b) => b.tag.length - a.tag.length)) {
    if (!has(rest, c.tag)) continue;
    out.push({ id: c.id, tag: c.tag });
    rest = rest.replaceAll(`@${c.tag}`, ' ');
  }
  return out;
}

/** "@Asadullo" typed by hand when there are two of them: nobody would get the message, so ask. */
export function unclearName(text: string, list: Colleague[]): string | null {
  let rest = text;
  for (const m of mentionsIn(text, list)) rest = rest.replaceAll(`@${m.tag}`, ' ');
  return list.find((c) => c.tag !== c.name && has(rest, c.name))?.name ?? null;
}

export interface TextPart {
  text: string;
  /** a mention; `me`: of the reader; `soft`: the "(ROP X)" after the name */
  kind?: 'tag' | 'me' | 'soft';
}

export function splitText(text: string, tags: { id: string; tag: string }[], me: string): TextPart[] {
  const list = tags.filter((t) => t.tag);
  if (!list.length) return [{ text }];
  const re = new RegExp(
    `(@(?:${[...list]
      .sort((a, b) => b.tag.length - a.tag.length)
      .map((t) => escape(t.tag))
      .join('|')})${END})`,
    'gu',
  );
  return text
    .split(re)
    .filter(Boolean)
    .flatMap((s): TextPart[] => {
      const hit = s.startsWith('@') && list.find((t) => `@${t.tag}` === s);
      if (!hit) return [{ text: s }];
      const cut = s.indexOf(' (');
      const kind = hit.id === me ? 'me' : 'tag';
      if (cut < 0) return [{ text: s, kind }];
      return [
        { text: s.slice(0, cut), kind },
        { text: ` ${s.slice(cut + 2).replace(/\)$/, '')}`, kind: 'soft' },
      ];
    });
}

/* ---- the feed ---- */

export type PersonKind = 'me' | 'op' | 'rop' | 'admin' | 'courier' | 'logistics' | 'system';

export interface Author {
  id: string | null;
  /** "Siz" or the first name */
  name: string;
  /** the whole name */
  full: string;
  initial: string;
  kind: PersonKind;
  /** "ROP", "ROP Dilnoza"; empty for me */
  role: string;
  /** "@tag" of this person; null: me, or not working here any more */
  tag: string | null;
}

interface Base {
  id: number;
  time: string;
  /** the instant, ms */
  at: number;
}
export interface TalkMessage extends Base {
  type: 'msg';
  by: Author;
  text: string;
  tags: { id: string; tag: string }[];
  replyTo: number | null;
}
export interface TalkCall extends Base {
  type: 'call';
  by: Author;
  secs: number;
  incoming: boolean;
  audio: string | null;
  /** a contact's name when it was not the client */
  contact: string | null;
  summary: { title: string; text: string; at: number }[];
  replyTo: null;
}
export interface TalkOrder extends Base {
  type: 'order';
  sum: string;
  items: string;
  place: string;
}
/** One changed field. `before` null: it was not written down (old history, health answers); '': it was empty. */
export interface ChangeRow {
  label: string;
  before: string | null;
  after: string;
}
/** Somebody changed something: a box with a row for each field. */
export interface TalkChange extends Base {
  type: 'change';
  by: Author;
  /** `data` boxes of one person made one after another are joined */
  what: 'data' | 'stage' | 'owner';
  rows: ChangeRow[];
  note?: string;
  /** the next call set together with the stage */
  next?: string;
}
export interface TalkTask extends Base {
  type: 'task';
  state: 'set' | 'moved' | 'done';
  by: Author;
  title: string;
  due?: string;
  /** a moved task: the time it had before */
  from?: string;
  /** who has to do it, when it is not the author */
  to?: string;
  result?: 'talked' | 'no_answer';
  note?: string;
  next?: string;
}
/** An open task whose time has passed; put in by the screen, it is not in the history. */
export interface TalkLate extends Base {
  type: 'late';
  title: string;
  /** "12 daq" */
  late: string;
}
export interface TalkLine extends Base {
  type: 'line';
  text: string;
  /** which filter it belongs to besides "Hammasi" */
  about: 'change' | 'task' | 'call';
  /** small print (a copied number): only under "O‘zgarishlar" */
  quiet?: boolean;
}
export type TalkItem = TalkMessage | TalkCall | TalkOrder | TalkChange | TalkTask | TalkLate | TalkLine;
/** what can be answered */
export type Said = TalkMessage | TalkCall;
export interface TalkDay {
  day: string;
  items: TalkItem[];
}

export type TalkFilter = 'all' | 'notes' | 'tasks' | 'calls' | 'changes';
export const FILTERS: [TalkFilter, string][] = [
  ['all', 'Hammasi'],
  ['notes', 'Izohlar'],
  ['tasks', 'Vazifalar'],
  ['calls', 'Qo‘ng‘iroqlar'],
  ['changes', 'O‘zgarishlar'],
];

export function shows(f: TalkFilter, x: TalkItem): boolean {
  switch (f) {
    case 'all':
      return !(x.type === 'line' && x.quiet);
    case 'notes':
      return x.type === 'msg';
    case 'tasks':
      return x.type === 'task' || x.type === 'late' || (x.type === 'line' && x.about === 'task');
    case 'calls':
      return x.type === 'call' || (x.type === 'line' && x.about === 'call');
    case 'changes':
      return x.type === 'order' || x.type === 'change' || (x.type === 'line' && x.about === 'change');
  }
}

/** Everything a search looks through. */
function wordsOf(x: TalkItem): string {
  switch (x.type) {
    case 'msg':
      return `${x.by.full} ${x.text}`;
    case 'call':
      return [x.by.full, x.contact, ...x.summary.flatMap((p) => [p.title, p.text])].join(' ');
    case 'order':
      return `Zakaz ${x.sum} ${x.items} ${x.place}`;
    case 'change':
      return [x.by.full, x.note, x.next, ...x.rows.flatMap((r) => [r.label, r.before, r.after])].join(' ');
    case 'task':
      return [x.by.full, x.title, x.note, x.due, x.next].join(' ');
    case 'late':
      return x.title;
    case 'line':
      return x.text;
  }
}
export const finds = (x: TalkItem, query: string) => plain(wordsOf(x)).includes(plain(query));

/** One line for a quoted message. */
export function brief(x: Said): string {
  return x.type === 'call' ? `Qo‘ng‘iroq, ${talked(x.secs)}` : x.text;
}

export const talked = (s: number) => (s < 60 ? `${s} soniya` : `${Math.floor(s / 60)} daqiqa`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Every message and call by its number: the question is quoted above its answer, also when the filter hides it. */
export function saidById(days: TalkDay[]): Map<number, Said> {
  const out = new Map<number, Said>();
  for (const d of days) for (const x of d.items) if (x.type === 'msg' || x.type === 'call') out.set(x.id, x);
  return out;
}

const NEAR = 10 * 60_000;

/** The message goes on right under the one before it: the same person, within 10 minutes, no question to quote. */
export const follows = (x: TalkItem, prev: TalkItem | undefined) =>
  x.type === 'msg' &&
  x.replyTo === null &&
  prev?.type === 'msg' &&
  prev.by.id === x.by.id &&
  prev.by.name === x.by.name &&
  x.at - prev.at <= NEAR;

/**
 * One person fills in several fields one after another: one box, not one for each. Within 10 minutes and with nothing
 * else between (small print does not count). The same field twice: the first "before", the last "after"; a field that
 * came back to what it was is left out.
 */
export function mergeChanges(items: TalkItem[]): TalkItem[] {
  const out: TalkItem[] = [];
  for (const x of items) {
    const at = out.findLastIndex((y) => !(y.type === 'line' && y.quiet));
    const last = out[at];
    if (
      !(x.type === 'change' && x.what === 'data') ||
      !(last?.type === 'change' && last.what === 'data') ||
      last.by.id !== x.by.id ||
      x.at - last.at > NEAR
    ) {
      out.push(x);
      continue;
    }
    const rows = last.rows.map((r) => ({ ...r }));
    for (const r of x.rows) {
      const same = rows.find((y) => y.label === r.label);
      if (same) same.after = r.after;
      else rows.push(r);
    }
    out[at] = { ...x, rows };
  }
  return out.flatMap((x): TalkItem[] => {
    if (x.type !== 'change' || x.what !== 'data') return [x];
    const rows = x.rows.filter((r) => r.before !== r.after);
    return rows.length ? [{ ...x, rows }] : [];
  });
}
