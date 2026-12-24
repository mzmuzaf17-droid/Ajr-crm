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
}
export interface TalkMessage extends Base {
  type: 'msg';
  by: Author;
  text: string;
  tags: { id: string; tag: string }[];
  replyTo: number | null;
  /** a task closed with these words */
  done?: string;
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
export interface TalkLine extends Base {
  type: 'line';
  text: string;
  /** which filter it belongs to besides "Hammasi" */
  about: 'change' | 'task' | 'call';
  /** small print (a copied number, an edited field): only under "O‘zgarishlar" */
  quiet?: boolean;
}
export type TalkItem = TalkMessage | TalkCall | TalkOrder | TalkLine;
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
      return (x.type === 'msg' && !!x.done) || (x.type === 'line' && x.about === 'task');
    case 'calls':
      return x.type === 'call' || (x.type === 'line' && x.about === 'call');
    case 'changes':
      return x.type === 'order' || (x.type === 'line' && x.about === 'change');
  }
}

/** One line for a quoted message. */
export function brief(x: TalkMessage | TalkCall): string {
  if (x.type === 'call') return `Qo‘ng‘iroq, ${talked(x.secs)}`;
  return x.done ? `Vazifa yopildi: ${x.done}. ${x.text}` : x.text;
}

export const talked = (s: number) => (s < 60 ? `${s} soniya` : `${Math.floor(s / 60)} daqiqa`);
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export interface Thread {
  /** an answer right under its question: indented, with an elbow line */
  nest: boolean;
  /** the line goes on to the next answer */
  more: boolean;
  /** the first message of a chain: a line starts under its picture */
  root: boolean;
  /** an answer to something further up: the question is quoted above it */
  far: TalkMessage | TalkCall | null;
}

/** How the shown messages hang together. `all` also has the ones the filter hides, for quotes. */
export function threads(days: TalkDay[], all: TalkDay[]): Map<number, Thread> {
  const byId = new Map<number, TalkMessage | TalkCall>();
  for (const d of all) for (const x of d.items) if (x.type === 'msg' || x.type === 'call') byId.set(x.id, x);
  const out = new Map<number, Thread>();
  for (const d of days) {
    let chain: number[] = [];
    let prev: Thread | null = null;
    for (const x of d.items) {
      if (x.type !== 'msg' && x.type !== 'call') continue;
      const parent = x.replyTo !== null ? byId.get(x.replyTo) : undefined;
      const nest = !!parent && chain.includes(parent.id);
      const t: Thread = { nest, more: false, root: false, far: parent && !nest ? parent : null };
      if (nest && prev) {
        prev.more = prev.nest;
        prev.root = !prev.nest;
        chain.push(x.id);
      } else chain = [x.id];
      out.set(x.id, t);
      prev = t;
    }
  }
  return out;
}
