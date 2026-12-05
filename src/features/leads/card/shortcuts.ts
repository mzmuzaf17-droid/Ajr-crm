/** Lead card keyboard shortcuts: one key, no modifiers, never while typing or in a dialog. */
export type CardShortcut = 'note' | 'task' | 'no_answer' | 'callback' | 'copy' | 'next' | 'prev' | 'help';

/** Window event the card parts listen to (detail: CardShortcut). */
export const SHORTCUT_EVENT = 'ajr:card-shortcut';

/** Help list (the "?" window) in the order an operator works. */
export const SHORTCUTS: { key: string; action: CardShortcut; label: string }[] = [
  { key: '1', action: 'no_answer', label: 'Ko‘tarmadi' },
  { key: '2', action: 'callback', label: 'Qayta qo‘ng‘iroq (vaqtni tanlash)' },
  { key: 'N', action: 'note', label: 'Izoh yozish' },
  { key: 'T', action: 'task', label: 'Vazifa qo‘shish' },
  { key: 'C', action: 'copy', label: 'Raqamni nusxalash' },
  { key: 'J', action: 'next', label: 'Keyingi lid' },
  { key: 'K', action: 'prev', label: 'Oldingi lid' },
  { key: '?', action: 'help', label: 'Shu ro‘yxat' },
];

/** Physical keys, so the Cyrillic layout works the same. */
const BY_CODE: Record<string, CardShortcut> = {
  KeyN: 'note',
  KeyT: 'task',
  Digit1: 'no_answer',
  Numpad1: 'no_answer',
  Digit2: 'callback',
  Numpad2: 'callback',
  KeyC: 'copy',
  KeyJ: 'next',
  KeyK: 'prev',
};

const BY_KEY: Record<string, CardShortcut> = {
  n: 'note',
  t: 'task',
  '1': 'no_answer',
  '2': 'callback',
  c: 'copy',
  j: 'next',
  k: 'prev',
};

export interface KeyInput {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  repeat?: boolean;
}

export function shortcutFor(e: KeyInput, ctx: { typing: boolean; dialog: boolean }): CardShortcut | null {
  if (ctx.typing || ctx.dialog || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) return 'help';
  if (e.shiftKey) return null;
  if (e.code && BY_CODE[e.code]) return BY_CODE[e.code]!;
  return BY_KEY[e.key.toLowerCase()] ?? null;
}

export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || !!el.isContentEditable;
}
