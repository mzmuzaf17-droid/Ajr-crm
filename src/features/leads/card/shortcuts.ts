/**
 * Lead card keyboard shortcuts: one key, no modifiers, never while typing or in a dialog.
 * 1 Ko‘tarmadi · 2 Qayta qo‘ng‘iroq · N izoh · T vazifa · C raqamni nusxalash · B buyurtma · J / K keyingi / oldingi lid.
 * No help window (V7-6): each button names its key in its hint (title, aria-keyshortcuts).
 */
export type CardShortcut = 'note' | 'task' | 'no_answer' | 'callback' | 'copy' | 'order' | 'next' | 'prev';

/** Window event the card parts listen to (detail: CardShortcut). */
export const SHORTCUT_EVENT = 'ajr:card-shortcut';
/** "Chat" asks the open card to show one message (detail: its id). */
export const MESSAGE_EVENT = 'ajr:card-message';
/** The unread messages of a card were read: "Chat" counts again. */
export const CHAT_EVENT = 'ajr:chat';
/** "Javob" at a message: the note box answers it (detail: its id). */
export const ANSWER_EVENT = 'ajr:card-answer';

/** Physical keys, so the Cyrillic layout works the same. */
const BY_CODE: Record<string, CardShortcut> = {
  KeyN: 'note',
  KeyT: 'task',
  Digit1: 'no_answer',
  Numpad1: 'no_answer',
  Digit2: 'callback',
  Numpad2: 'callback',
  KeyC: 'copy',
  KeyB: 'order',
  KeyJ: 'next',
  KeyK: 'prev',
};

const BY_KEY: Record<string, CardShortcut> = {
  n: 'note',
  t: 'task',
  '1': 'no_answer',
  '2': 'callback',
  c: 'copy',
  b: 'order',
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
  if (e.shiftKey) return null;
  if (e.code && BY_CODE[e.code]) return BY_CODE[e.code]!;
  return BY_KEY[e.key.toLowerCase()] ?? null;
}

export function isTypingTarget(el: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  if (!el) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || !!el.isContentEditable;
}
