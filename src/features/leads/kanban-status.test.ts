import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import { cardStatus } from './kanban-status';

// 29 Nov 2026, 12:00 in Tashkent.
const now = new Date('2026-11-29T07:00:00Z');
const open = {
  stage: 'callback' as const,
  next_due: null,
  order_total: null,
  lost_reason: null,
  stage_changed_at: '2026-11-28T05:10:00Z',
};

describe('kanban card status (bottom row)', () => {
  it('open lead: always the day and the time of the next call; late only once it has passed', () => {
    expect(cardStatus({ ...open, next_due: '2026-11-29T06:59:00Z' }, now)).toEqual({
      kind: 'due',
      tone: 'overdue',
      late: true,
      label: '29-noy, 11:59',
      title: 'Muddati o‘tgan: bugun 11:59',
      line: null,
    });
    expect(cardStatus({ ...open, next_due: '2026-11-29T09:30:00Z' }, now)).toMatchObject({
      tone: 'today',
      late: false,
      label: '29-noy, 14:30',
      title: 'Keyingi qo‘ng‘iroq: bugun 14:30',
    });
    expect(cardStatus({ ...open, next_due: '2026-12-01T05:00:00Z' }, now)).toMatchObject({
      tone: 'later',
      late: false,
      label: '1-dek, 10:00',
    });
  });

  it('a new lead is due the moment it comes: its time is shown, but not as late', () => {
    expect(cardStatus({ ...open, stage: 'new', next_due: '2026-11-29T06:59:00Z' }, now)).toMatchObject({
      tone: 'overdue',
      late: false,
      label: '29-noy, 11:59',
    });
  });

  it('open lead without a task says so', () => {
    expect(cardStatus(open, now)).toMatchObject({ kind: 'none', label: 'Vazifasiz', line: null });
  });

  it('a closed lead: the sum or the reason in the note line, and when it was closed; never a due time', () => {
    const due = '2026-11-20T05:00:00Z';
    expect(
      cardStatus({ ...open, stage: 'refused', next_due: due, order_total: null, lost_reason: 'expensive' }, now),
    ).toEqual({
      kind: 'closed',
      late: false,
      label: '28-noy, 10:10',
      title: 'Atkaz: kecha 10:10',
      line: 'Qimmat',
    });
    expect(cardStatus({ ...open, stage: 'invalid', next_due: due }, now)).toMatchObject({ kind: 'closed', line: null });
    expect(cardStatus({ ...open, stage: 'confirmed', next_due: due, order_total: 760000 }, now)).toMatchObject({
      kind: 'closed',
      line: money(760000),
      label: '28-noy, 10:10',
    });
  });

  it('order: where it is on its way, red when it came back (B1.4)', () => {
    const order = { ...open, stage: 'confirmed' as const, order_total: 760000, order_approval: 'ok' as const };
    expect(cardStatus({ ...order, order_approval: 'waiting' }, now)).toMatchObject({
      label: 'ROP tasdig‘i kutilmoqda',
      late: false,
      line: money(760000),
    });
    expect(cardStatus({ ...order, order_approval: 'rejected' }, now)).toMatchObject({
      label: 'ROP qaytardi',
      late: true,
    });
    expect(cardStatus(order, now)).toMatchObject({ label: 'Logistikada', late: false });
    expect(cardStatus({ ...order, order_delivery: 'returned', order_return_reason: 'not_home' }, now)).toMatchObject({
      label: 'Atkaz: uyda yo‘q',
      late: true,
    });
  });

  it('a marked order waits one day in "Zakaz" saying so, then its lane shows the day it was marked (B1.5)', () => {
    const order = { ...open, stage: 'confirmed' as const, order_total: 760000, order_approval: 'ok' as const };
    // Marked Uspeshka today at 10:00 (Tashkent): still in "Zakaz", moves tomorrow at 10:00.
    const won = { ...order, order_delivery: 'delivered' as const, order_done_at: '2026-11-29T05:00:00Z' };
    expect(cardStatus({ ...won, lane: 'confirmed' }, now)).toMatchObject({
      label: 'Uspeshka',
      title: expect.stringContaining('Uspeshka ustuniga o‘tadi: ertaga 10:00'),
    });
    expect(cardStatus({ ...won, lane: 'won', order_done_at: '2026-11-28T05:10:00Z' }, now)).toMatchObject({
      label: '28-noy, 10:10',
    });
    const lost = { ...order, order_delivery: 'returned' as const, order_return_reason: 'not_home' as const };
    expect(cardStatus({ ...lost, lane: 'confirmed', order_done_at: '2026-11-29T05:00:00Z' }, now)).toMatchObject({
      label: 'Atkaz: uyda yo‘q',
      late: true,
      title: expect.stringContaining('Atkaz ustuniga o‘tadi'),
    });
    expect(cardStatus({ ...lost, lane: 'refused', order_done_at: '2026-11-28T05:10:00Z' }, now)).toMatchObject({
      label: '28-noy, 10:10',
      late: true,
    });
  });
});
