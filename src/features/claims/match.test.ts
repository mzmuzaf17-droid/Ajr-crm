import { describe, expect, it } from 'vitest';
import { findClaims, type ClaimRule } from './match';

/** The three phrases the migration starts with. */
const RULES: ClaimRule[] = [
  { phrase: 'davola', hint: 'h1', exceptions: 'davolanyapti, davolangan, davolanmoqda, davolamay' },
  { phrase: '100% kafolat', hint: 'h2', exceptions: null },
  {
    phrase: 'dori',
    hint: 'h3',
    exceptions: 'dori emas, dorivor, dorixona, dori ichadi, dori ichyapti, dori ichgan, dorilar ichadi',
  },
];
const found = (text: string, rules = RULES) => findClaims(text, rules).map((h) => h.found);

describe('forbidden promises in a text (B3.2)', () => {
  it('finds the phrase with any ending and shows it as written', () => {
    expect(found('Bu mahsulot Davolaydi!')).toEqual(['Davolaydi']);
    expect(found('Bosimni davolash uchun')).toEqual(['davolash']);
    expect(found('Bizda 100% kafolat bor')).toEqual(['100% kafolat']);
    expect(found('100 % kafolatlaymiz, 100 foiz kafolat')).toEqual(['100 % kafolatlaymiz']);
    expect(found('Bu eng yaxshi dorimiz')).toEqual(['dorimiz']);
    expect(findClaims('dori', RULES)[0]!.hint).toBe('h3');
  });

  it('exceptions stay quiet, but only where they stand', () => {
    for (const ok of [
      'Bu dori emas, qo‘shimcha',
      'dorixonadan oladi',
      'dorivor o‘simlik',
      'Shifokorda davolanyapti',
      'BAD davolamaydi',
      'Bosimga dori ichadi',
    ])
      expect(found(ok), ok).toEqual([]);
    expect(found('Dori emas dedim, keyin bu dori dedim')).toEqual(['dori']);
  });

  it('does not match inside a word or across other words', () => {
    expect(found('Mahdori degan joyda, 100 ta kafolat xati, 1100% kafolat')).toEqual([]);
    expect(found('')).toEqual([]);
  });

  it('Cyrillic text and any apostrophe are the same letters', () => {
    expect(found('Бу дорини ичинг, даволайди')).toEqual(['даволайди', 'дорини']);
    const rule = [{ phrase: 'yon ta’siri yo‘q', hint: null, exceptions: null }];
    expect(found("Hech qanday yon ta'siri yo'q", rule)).toEqual(["yon ta'siri yo'q"]);
    expect(found('Ён таъсири йўқ', rule)).toEqual(['Ён таъсири йўқ']);
  });

  it('a phrase without letters never matches everything', () => {
    expect(found('har qanday matn', [{ phrase: ' !! ', hint: null, exceptions: ' , ' }])).toEqual([]);
  });
});
