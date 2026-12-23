import { describe, expect, it } from 'vitest';
import { isTypingTarget, shortcutFor } from './shortcuts';

const free = { typing: false, dialog: false };

describe('lead card shortcuts', () => {
  it('maps the documented keys', () => {
    expect(shortcutFor({ key: 'n', code: 'KeyN' }, free)).toBe('note');
    expect(shortcutFor({ key: 't', code: 'KeyT' }, free)).toBe('task');
    expect(shortcutFor({ key: '1', code: 'Digit1' }, free)).toBe('no_answer');
    expect(shortcutFor({ key: '2', code: 'Digit2' }, free)).toBe('callback');
    expect(shortcutFor({ key: 'c', code: 'KeyC' }, free)).toBe('copy');
    expect(shortcutFor({ key: 'b', code: 'KeyB' }, free)).toBe('order');
    expect(shortcutFor({ key: 'j', code: 'KeyJ' }, free)).toBe('next');
    expect(shortcutFor({ key: 'k', code: 'KeyK' }, free)).toBe('prev');
  });

  it('has no help window key any more (V7-6): "?" does nothing', () => {
    expect(shortcutFor({ key: '?', code: 'Slash', shiftKey: true }, free)).toBeNull();
    expect(shortcutFor({ key: '?' }, free)).toBeNull();
  });

  it('works with the Cyrillic layout and the number pad', () => {
    expect(shortcutFor({ key: 'т', code: 'KeyN' }, free)).toBe('note');
    expect(shortcutFor({ key: 'е', code: 'KeyT' }, free)).toBe('task');
    expect(shortcutFor({ key: 'с', code: 'KeyC' }, free)).toBe('copy');
    expect(shortcutFor({ key: '1', code: 'Numpad1' }, free)).toBe('no_answer');
  });

  it('falls back to the typed character when the key code is unknown', () => {
    expect(shortcutFor({ key: 'N' }, free)).toBe('note');
  });

  it('is ignored while typing, in a dialog, with modifiers or on key repeat', () => {
    expect(shortcutFor({ key: 'n', code: 'KeyN' }, { typing: true, dialog: false })).toBeNull();
    expect(shortcutFor({ key: '1', code: 'Digit1' }, { typing: false, dialog: true })).toBeNull();
    expect(shortcutFor({ key: 'c', code: 'KeyC', ctrlKey: true }, free)).toBeNull();
    expect(shortcutFor({ key: 'c', code: 'KeyC', metaKey: true }, free)).toBeNull();
    expect(shortcutFor({ key: 'j', code: 'KeyJ', altKey: true }, free)).toBeNull();
    expect(shortcutFor({ key: 'N', code: 'KeyN', shiftKey: true }, free)).toBeNull();
    expect(shortcutFor({ key: '1', code: 'Digit1', repeat: true }, free)).toBeNull();
    expect(shortcutFor({ key: 'x', code: 'KeyX' }, free)).toBeNull();
  });

  it('knows which elements take typing', () => {
    expect(isTypingTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isTypingTarget({ tagName: 'TEXTAREA' })).toBe(true);
    expect(isTypingTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isTypingTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isTypingTarget(null)).toBe(false);
  });
});
