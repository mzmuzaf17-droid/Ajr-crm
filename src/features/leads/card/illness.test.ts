import { describe, expect, it } from 'vitest';
import { scriptFor } from './client-fields';
import { findIllness, ILLNESSES, readScale, zonesOf } from './illness';

const of = (id: string) => ILLNESSES.find((x) => x.id === id)!;
const tone = (id: string, v: string, gender: string | null = null) =>
  readScale(of(id), zonesOf(of(id), gender), v)?.zone.tone;

describe('illness pages', () => {
  it('six illnesses, each with four questions, places and sources', () => {
    expect(ILLNESSES).toHaveLength(6);
    for (const x of ILLNESSES) {
      expect(x.questions).toHaveLength(4);
      expect(x.symptoms.some((s) => s.at)).toBe(true);
      expect(x.consequences.length).toBeGreaterThan(0);
      expect(x.nutrients.every((n) => n.care)).toBe(true);
      expect(x.sources.every((s) => s.url.startsWith('https://'))).toBe(true);
    }
  });
  it('never promises what a supplement must not promise', () => {
    expect(JSON.stringify(ILLNESSES)).not.toMatch(/davolaydi|kafolat/i);
  });
  it('the number falls in the right zone', () => {
    expect(['139', '140', '179', '180'].map((v) => tone('bosim', v))).toEqual(['ok', 'mid', 'mid', 'hi']);
    expect(['3,9', '4', '6.0', '6,1', '7'].map((v) => tone('diabet', v))).toEqual(['hi', 'ok', 'ok', 'mid', 'hi']);
    expect(tone('temir', '125', 'ayol')).toBe('ok');
    expect(tone('temir', '125', 'erkak')).toBe('hi');
    expect(tone('temir', '125')).toBe('mid');
    expect(tone('temir', '118')).toBe('hi');
    expect(['30', '31'].map((v) => tone('bogim', v))).toEqual(['mid', 'hi']);
    expect(['7', '8'].map((v) => tone('gastrit', v))).toEqual(['mid', 'hi']);
    expect(['', 'abc', '-5'].map((v) => tone('bosim', v))).toEqual([undefined, undefined, undefined]);
  });
  it('the mark never leaves the scale', () => {
    for (const v of ['0', '9999']) {
      const { left } = readScale(of('bosim'), zonesOf(of('bosim'), null), v)!;
      expect(left).toBeGreaterThan(0);
      expect(left).toBeLessThan(100);
    }
  });
  it('search by complaint, any apostrophe', () => {
    expect(findIllness('bosh ayl').map((x) => x.illness.id)).toEqual(['bosim', 'temir']);
    expect(findIllness("bo'g'im").map((x) => x.illness.id)).toContain('bogim');
    expect(findIllness('bo')).toEqual([]);
    expect(findIllness('zzzz')).toEqual([]);
  });
  it('opens by the problem of the client', () => {
    const list = ILLNESSES.map((x) => ({ id: x.id, title: x.words }));
    expect(scriptFor('Bosimi baland, 4 yil', list)).toBe('bosim');
    expect(scriptFor('Qandli diabet', list)).toBe('diabet');
    expect(scriptFor('Oshqozoni og‘riydi', list)).toBe('gastrit');
    expect(scriptFor('Tizzasi', list)).toBe('bogim');
    expect(scriptFor('Bosh og‘rig‘i', list)).toBeNull();
  });
});
