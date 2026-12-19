import { describe, expect, it } from 'vitest';
import { DELIVERY_LABEL, RETURN_REASONS, RETURN_REASON_LABEL, deliveryChoices, needsNote } from './rules';

describe('delivery steps (B1)', () => {
  it('offers only the allowed next steps, the same as set_order_delivery in Postgres', () => {
    expect(deliveryChoices(null)).toEqual(['with_courier', 'canceled']);
    expect(deliveryChoices('with_courier')).toEqual(['delivered', 'returned']);
    expect(deliveryChoices('returned')).toEqual(['with_courier', 'canceled']);
    expect(deliveryChoices('delivered')).toEqual([]);
    expect(deliveryChoices('canceled')).toEqual([]);
  });

  it('has Uzbek labels and the agreed return reasons', () => {
    expect(DELIVERY_LABEL.with_courier).toBe('Kuryerga berildi');
    expect(RETURN_REASONS).toEqual(['refused', 'not_home', 'phone_off', 'wrong_address', 'changed_mind', 'other']);
    expect(RETURN_REASON_LABEL.not_home).toBe('Uyda yo‘q');
    expect(needsNote('other')).toBe(true);
    expect(needsNote('refused')).toBe(false);
  });
});
