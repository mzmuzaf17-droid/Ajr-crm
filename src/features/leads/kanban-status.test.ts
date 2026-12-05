import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import { cardStatus } from './kanban-status';

// 29 Nov 2026, 12:00 in Tashkent.
const now = new Date('2026-11-29T07:00:00Z');
const open = { stage: 'callback' as const, next_due: null, order_total: null, lost_reason: null };

describe('kanban card status (bottom row)', () => {
  it('open lead: the next call time, red only once it has passed', () => {
    expect(cardStatus({ ...open, next_due: '2026-11-29T06:59:00Z' }, now)).toMatchObject({
      kind: 'due',
      tone: 'overdue',
      label: '11:59',
      title: 'Muddati o‘tgan: bugun 11:59',
    });
    expect(cardStatus({ ...open, next_due: '2026-11-29T09:30:00Z' }, now)).toMatchObject({
      kind: 'due',
      tone: 'today',
      label: '14:30',
      title: 'Keyingi qo‘ng‘iroq: bugun 14:30',
    });
    expect(cardStatus({ ...open, next_due: '2026-12-01T05:00:00Z' }, now)).toMatchObject({
      kind: 'due',
      tone: 'later',
      label: '1-dek',
    });
  });

  it('open lead without a task says so', () => {
    expect(cardStatus(open, now)).toEqual({ kind: 'none', label: 'Vazifasiz' });
  });

  it('a closed lead never shows a due chip, even with a leftover personal task', () => {
    const due = '2026-11-20T05:00:00Z';
    expect(cardStatus({ stage: 'refused', next_due: due, order_total: null, lost_reason: 'expensive' }, now)).toEqual({
      kind: 'reason',
      label: 'Qimmat',
    });
    expect(cardStatus({ stage: 'invalid', next_due: due, order_total: null, lost_reason: null }, now)).toEqual({
      kind: 'none',
      label: null,
    });
    expect(cardStatus({ stage: 'confirmed', next_due: due, order_total: 760000, lost_reason: null }, now)).toEqual({
      kind: 'money',
      label: money(760000),
    });
  });
});
