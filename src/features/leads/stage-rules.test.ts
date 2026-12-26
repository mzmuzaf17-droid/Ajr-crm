import { describe, expect, it } from 'vitest';
import { allowedActions, dropMode, laneOf } from './stage-rules';

describe('kanban drop rules', () => {
  it('same column is a no-op', () => {
    expect(dropMode('callback', 'callback', false)).toEqual({ kind: 'same' });
  });

  it('"Ko‘tarmadi" is saved at once, other stages ask for details', () => {
    expect(dropMode('new', 'no_answer', false)).toEqual({ kind: 'direct' });
    for (const to of ['consulting', 'callback', 'almost', 'confirmed', 'refused', 'invalid'] as const)
      expect(dropMode('new', to, false)).toEqual({ kind: 'form' });
  });

  it('nothing goes back to "Yangi lead"', () => {
    expect(dropMode('no_answer', 'new', true).kind).toBe('blocked');
  });

  it('a confirmed order moves only for admin', () => {
    expect(dropMode('confirmed', 'callback', false).kind).toBe('blocked');
    expect(dropMode('confirmed', 'callback', true)).toEqual({ kind: 'form' });
    expect(allowedActions('confirmed', false)).toEqual([]);
  });

  it('closed leads reopen, but not into "Ko‘tarmadi"', () => {
    expect(dropMode('refused', 'consulting', false)).toEqual({ kind: 'form' });
    expect(dropMode('invalid', 'no_answer', false).kind).toBe('blocked');
  });

  it('blocked drops explain why in plain words', () => {
    const r = dropMode('confirmed', 'refused', false);
    expect(r.kind === 'blocked' && r.reason).toMatch(/admin/);
  });
});

describe('orders on their way (B1.4)', () => {
  it('"Uspeshka" is a lane of its own, and nobody drags a card into it', () => {
    // The lane comes from v_leads (B1.5: a marked order waits one day in "Zakaz"; tests/db/orders-section.test.ts).
    expect(laneOf({ lane: 'won' })).toBe('won');
    expect(laneOf({ lane: 'confirmed' })).toBe('confirmed');
    expect(dropMode('almost', 'won', true)).toEqual({ kind: 'blocked', reason: 'Uspeshkani logistika belgilaydi' });
  });

  it('an order with the courier or taken by the client holds its lead, for the admin too', () => {
    expect(allowedActions('confirmed', true, 'with_courier')).toEqual([]);
    expect(allowedActions('confirmed', true, 'delivered')).toEqual([]);
    expect(allowedActions('confirmed', true, 'returned')).toContain('refused');
  });
});
