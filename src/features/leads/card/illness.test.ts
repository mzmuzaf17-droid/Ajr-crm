import { describe, expect, it } from 'vitest';
import { findIllness, GROUPS, ILLNESSES, illnessesIn, readScale, zonesOf } from './illness';

const of = (id: string) => ILLNESSES.find((x) => x.id === id)!;
const tone = (id: string, v: string, gender: string | null = null) =>
  readScale(of(id), zonesOf(of(id), gender), v)?.zone.tone;

describe('illness pages', () => {
  it('24 illnesses, each with four questions, places, stages and sources', () => {
    expect(ILLNESSES).toHaveLength(24);
    expect(new Set(ILLNESSES.map((x) => x.id)).size).toBe(24);
    for (const [g] of GROUPS) expect(ILLNESSES.filter((x) => x.group === g).length).toBeGreaterThan(1);
    for (const x of ILLNESSES) {
      expect(x.questions).toHaveLength(4);
      expect(x.symptoms.some((s) => s.at)).toBe(true);
      // What save_illness accepts, and a zone names a stage that exists.
      expect(x.id).toMatch(/^[a-z]{2,20}$/);
      expect(x.symptoms.every((s) => s.text.length <= 80)).toBe(true);
      expect(x.stages.list.length).toBeGreaterThan(1);
      const names = x.stages.list.map((s) => s.name);
      for (const g of [null, 'ayol', 'erkak'])
        for (const z of zonesOf(x, g)) if (z.stage) expect(names).toContain(z.stage);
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
    expect(tone('temir', '125', 'erkak')).toBe('mid');
    expect(tone('temir', '125')).toBe('mid');
    expect(['118', '105', '79'].map((v) => tone('temir', v))).toEqual(['mid', 'hi', 'hi']);
    expect(readScale(of('bosim'), zonesOf(of('bosim'), null), '165')?.zone.stage).toBe('2-daraja');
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
    expect(findIllness('bosh ayl').map((x) => x.illness.id)).toEqual(['bosim', 'temir', 'stress']);
    expect(findIllness("bo'g'im").map((x) => x.illness.id)).toContain('bogim');
    expect(findIllness('bo')).toEqual([]);
    expect(findIllness('zzzz')).toEqual([]);
  });
  it('opens by the problem of the client', () => {
    const first = (t: string) => illnessesIn(t)[0];
    expect(first('Bosimi baland, 4 yil')).toBe('bosim');
    expect(first('Qandli diabet')).toBe('diabet');
    expect(first('Oshqozoni og‘riydi')).toBe('gastrit');
    expect(first('Tizzasi')).toBe('bogim');
    expect(first('Bosh og‘rig‘i')).toBe('migren');
    expect(first('Beli og‘riydi')).toBe('bel');
    expect(first('Belgisi yo‘q')).toBeUndefined();
    expect(first('Umumiy holsizlik')).toBeUndefined();
    expect(illnessesIn('Qandi bor, bosimi ham')).toEqual(['diabet', 'bosim']);
  });
});
