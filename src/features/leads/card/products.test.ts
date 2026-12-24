import { describe, expect, it } from 'vitest';
import { ILLNESSES } from './illness';
import { adviseProducts, productInfo, type Person } from './products';

const LIST = ['AJR Sedana Men', 'AJR Sedana Women', 'AJR Sedana Kids', 'AJR Sedana Omega', 'Ocean Estet for Men'].map(
  (name) => ({ id: name, name }),
);
const who = (p: Partial<Person> = {}): Person => ({
  gender: null,
  age: null,
  pregnant: false,
  allergy: '',
  chronic: '',
  marked: {},
  ...p,
});
const verdicts = (illness: string, p: Partial<Person> = {}) =>
  Object.fromEntries(adviseProducts(illness, who(p), LIST).map((a) => [a.name.split(' ').at(-1)!, a.verdict]));

describe('product advice', () => {
  it('finds a product by its name; the site says nothing about Ocean Estet', () => {
    expect(LIST.map((p) => productInfo(p.name)?.key)).toEqual(['men', 'women', 'kids', 'omega', undefined]);
    expect(productInfo('AJR Qora Sedana')?.key).toBe('sedana');
    expect(adviseProducts('uyqu', who(), LIST).find((a) => a.name.startsWith('Ocean'))).toMatchObject({
      verdict: 'none',
      why: expect.stringContaining('saytda yo‘q'),
    });
  });
  it('by gender and age', () => {
    expect(verdicts('uyqu', { gender: 'ayol', age: 40 })).toMatchObject({ Women: 'fit', Kids: 'no', Omega: 'none' });
    expect(verdicts('erkak', { gender: 'ayol' }).Women).toBe('none');
    expect(verdicts('dvit', { age: 5 })).toMatchObject({ Kids: 'fit', Omega: 'care', Women: 'no' });
    expect(verdicts('dvit', { age: 40 })).toMatchObject({ Kids: 'no', Omega: 'fit' });
  });
  it('a reason against it wins: diabetes, thyroid, liver, pregnancy, allergy', () => {
    expect(verdicts('uyqu', { gender: 'ayol', marked: { diabet: { symptoms: [], stage: null } } }).Women).toBe('no');
    expect(verdicts('uyqu', { gender: 'ayol', chronic: 'qandli diabet' }).Women).toBe('no');
    expect(verdicts('stress', { gender: 'ayol', chronic: 'jigar' }).Women).toBe('no');
    expect(verdicts('qalqon').Women).toBe('no');
    expect(verdicts('uyqu', { gender: 'ayol', pregnant: true }).Women).toBe('no');
    expect(verdicts('bosim', { allergy: 'Baliq' }).Omega).toBe('no');
    expect(verdicts('bosim', { allergy: 'penitsillin' }).Omega).toBe('care');
    expect(verdicts('uyqu', { gender: 'ayol', chronic: 'bosimi baland' }).Women).toBe('care');
  });
  it('the best stands first, the forbidden last', () => {
    expect(adviseProducts('bosim', who({ gender: 'erkak', age: 50 }), LIST)[0]!.name).toBe('AJR Sedana Omega');
    expect(adviseProducts('diabet', who(), LIST).at(-1)!.verdict).toBe('no');
  });
  it('never promises', () => {
    for (const x of ILLNESSES)
      expect(JSON.stringify(adviseProducts(x.id, who(), [...LIST, { id: 's', name: 'Qora Sedana' }]))).not.toMatch(
        /davolaydi|kafolat/i,
      );
  });
});
