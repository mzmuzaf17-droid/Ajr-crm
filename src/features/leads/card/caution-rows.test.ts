import { describe, expect, it } from 'vitest';
import { groupCautions, type Caution } from './caution-rows';

const names = new Map([
  ['a', 'Omega'],
  ['b', 'Men'],
]);
const rows: Caution[] = [
  { product_id: 'a', kind: 'allergy', status: 'warn', answer: 'baliq', rule: 'Baliq yog‘i bor' },
  { product_id: 'b', kind: 'allergy', status: 'warn', answer: 'baliq', rule: null },
  { product_id: null, kind: 'allergy', status: 'warn', answer: 'baliq', rule: null },
  { product_id: 'a', kind: 'pregnancy', status: 'ask', answer: null, rule: 'Mumkin emas' },
];

describe('groupCautions (B3.1)', () => {
  it('one group per question, with the rule of each chosen product', () => {
    expect(groupCautions(rows, ['a', 'b'], names)).toEqual({
      warn: [{ kind: 'allergy', answer: 'baliq', rules: [{ product: 'Omega', rule: 'Baliq yog‘i bor' }] }],
      ask: [{ kind: 'pregnancy', answer: null, rules: [{ product: 'Omega', rule: 'Mumkin emas' }] }],
    });
  });
  it('a product without a rule still warns; other products do not leak in', () => {
    expect(groupCautions(rows, ['b'], names)).toEqual({
      warn: [{ kind: 'allergy', answer: 'baliq', rules: [] }],
      ask: [],
    });
  });
  it('no product chosen: the general warning', () => {
    expect(groupCautions(rows, [], names)).toEqual({
      warn: [{ kind: 'allergy', answer: 'baliq', rules: [] }],
      ask: [],
    });
  });
});
