import { describe, expect, it } from 'vitest';
import type { OrderStep } from '@/features/delivery/rules';
import { IN_PROCESS, ORDER_PARTS, partKeyOf, partOf } from './parts';

const STEPS: OrderStep[] = ['waiting', 'rejected', 'give', 'way', 'won', 'lost', 'canceled'];

describe('Buyurtmalar tabs (B1.5)', () => {
  it('every order is in exactly one tab besides "Hammasi"', () => {
    for (const s of STEPS) {
      const tabs = ORDER_PARTS.filter((p) => p.steps && (p.steps as readonly OrderStep[]).includes(s));
      expect(
        tabs.map((t) => t.key),
        s,
      ).toEqual([partKeyOf(s)]);
    }
  });
  it('a sent-back order waits with the ROP; a cancelled one ended like an Atkaz', () => {
    expect(partKeyOf('rejected')).toBe('rop');
    expect(partKeyOf('canceled')).toBe('atkaz');
  });
  it('"Jarayonda" is everything not yet Uspeshka, Atkaz or cancelled', () => {
    expect(STEPS.filter((s) => !IN_PROCESS.includes(s))).toEqual(['won', 'lost', 'canceled']);
  });
  it('an unknown tab is "Hammasi"', () => {
    expect(partOf('nimadir').key).toBe('hammasi');
    expect(partOf(undefined).key).toBe('hammasi');
    expect(partOf('kuryer').label).toBe('Kuryerda');
  });
});
