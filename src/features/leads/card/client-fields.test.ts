import { describe, expect, it } from 'vitest';
import { joinAnswers, parseAgeGender, parseProblem, scriptFor, speakTo } from './client-fields';

describe('client panel rows', () => {
  it('splits the problem from "since when"', () => {
    expect(parseProblem('Qon bosimi, 4 yil')).toEqual({ problem: 'Qon bosimi', since: '4 yil' });
    expect(parseProblem('Bosh, bel og‘rig‘i')).toEqual({ problem: 'Bosh, bel og‘rig‘i', since: '' });
    expect(parseProblem('Bosh, bel og‘rig‘i, 2 oydan beri')).toEqual({
      problem: 'Bosh, bel og‘rig‘i',
      since: '2 oydan beri',
    });
    expect(parseProblem('Uyqusizlik')).toEqual({ problem: 'Uyqusizlik', since: '' });
  });
  it('reads age and gender in any order', () => {
    expect(parseAgeGender('38, ayol')).toEqual({ age: '38', gender: 'ayol' });
    expect(parseAgeGender('erkak 45 yosh')).toEqual({ age: '45', gender: 'erkak' });
    expect(parseAgeGender('27')).toEqual({ age: '27', gender: '' });
    expect(parseAgeGender('')).toEqual({ age: '', gender: '' });
    expect(parseAgeGender('bilmayman')).toBeNull();
    expect(parseAgeGender('999')).toBeNull();
  });
  it('joins only what is known', () => {
    expect(joinAnswers('Qon bosimi', null, '')).toBe('Qon bosimi');
    expect(joinAnswers(38, 'ayol')).toBe('38, ayol');
  });
});

describe('sales scripts for this client', () => {
  it('says the name the way people speak', () => {
    expect(speakTo('Madina Karimova', 'ayol')).toBe('Madina opa');
    expect(speakTo(' Jasur ', 'erkak')).toBe('Jasur aka');
    expect(speakTo('Madina', null)).toBe('Madina');
  });
  it('finds the script by the words of the problem', () => {
    const list = [
      { id: 'qon', title: 'Qon bosimi' },
      { id: 'bogim', title: 'Bo‘g‘im og‘rig‘i' },
      { id: 'diabet', title: 'Qandli diabet' },
      { id: 'oshqozon', title: 'Oshqozon' },
    ];
    expect(scriptFor('Qon bosimi', list)).toBe('qon');
    expect(scriptFor('bosimi baland, boshi og‘riydi', list)).toBe('qon');
    expect(scriptFor("Bo'g'imlari shishgan", list)).toBe('bogim');
    expect(scriptFor('oshqozoni', list)).toBe('oshqozon');
    expect(scriptFor('Soch to‘kilishi', list)).toBeNull();
    expect(scriptFor('', list)).toBeNull();
  });
});
