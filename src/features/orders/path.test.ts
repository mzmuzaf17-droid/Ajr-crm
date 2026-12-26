import { describe, expect, it } from 'vitest';
import { orderPath, type PathInput } from './path';

const base: PathInput = {
  placed_at: '2026-12-25T09:20:00Z',
  operator_name: 'Operator 1',
  approval: 'ok',
  approved_at: '2026-12-25T09:48:00Z',
  approved_by_name: 'ROP 1',
  approval_reason: null,
  approval_note: null,
  delivery_state: null,
  handed_at: null,
  delivery_date: null,
  courier_name: null,
  delivered_at: null,
  returned_at: null,
  return_reason: null,
  qty: 3,
  total: 900_000,
  taken_total: null,
};
const labels = (o: PathInput) => orderPath(o).map((s) => `${s.tone}:${s.label}`);

describe('the way of an order on the "Buyurtmalar" page (B1.5)', () => {
  it('waits at the ROP, or was sent back with the reason', () => {
    expect(labels({ ...base, approval: 'waiting', approved_at: null })).toEqual([
      'done:Zakaz urildi',
      'now:ROP tasdig‘i kutilmoqda',
    ]);
    const back = orderPath({
      ...base,
      approval: 'rejected',
      approval_reason: 'address',
      approval_note: 'uy raqami yo‘q',
    });
    expect(back.at(-1)).toMatchObject({ tone: 'bad', label: 'ROP qaytardi', detail: 'Manzil: uy raqami yo‘q' });
  });
  it('goes to the logistics, then the courier, then Uspeshka', () => {
    expect(labels(base)).toEqual([
      'done:Zakaz urildi',
      'done:ROP tasdiqladi',
      'now:Logistikada: kuryerga berilishi kutilmoqda',
    ]);
    const road = {
      ...base,
      delivery_state: 'with_courier' as const,
      handed_at: '2026-12-26T04:00:00Z',
      courier_name: 'Anvar',
      delivery_date: '2026-12-26',
    };
    expect(orderPath(road).at(-1)).toMatchObject({
      tone: 'now',
      label: 'Kuryerga berildi',
      detail: 'Anvar, yetkazish 26.12.2026',
    });
    const won = orderPath({ ...road, delivery_state: 'delivered', delivered_at: '2026-12-26T06:05:00Z' });
    expect(won.at(-1)).toMatchObject({ tone: 'won', label: 'Uspeshka', detail: '3 dona, pul to‘liq olindi' });
    expect(
      orderPath({
        ...road,
        delivery_state: 'delivered',
        delivered_at: '2026-12-26T06:05:00Z',
        taken_total: 300_000,
      }).at(-1)!.detail,
    ).toBe('bir qismini oldi');
  });
  it('Atkaz says why; a cancelled order says it was cancelled', () => {
    const road = { ...base, handed_at: '2026-12-26T04:00:00Z', courier_name: 'Anvar' };
    const lost = orderPath({
      ...road,
      delivery_state: 'returned',
      returned_at: '2026-12-26T07:00:00Z',
      return_reason: 'not_home',
    });
    expect(lost.at(-1)).toMatchObject({ tone: 'bad', label: 'Atkaz', detail: 'Uyda yo‘q' });
    expect(labels({ ...road, delivery_state: 'canceled', return_reason: 'refused' }).slice(-2)).toEqual([
      'bad:Atkaz',
      'bad:Bekor qilindi',
    ]);
    expect(labels({ ...base, delivery_state: 'canceled' }).at(-1)).toBe('bad:Bekor qilindi');
    // Cancelled before the ROP confirmed it: it waits for nobody any more.
    for (const approval of ['waiting', 'rejected'] as const)
      expect(labels({ ...base, approval, approved_at: null, delivery_state: 'canceled' })).toEqual([
        'done:Zakaz urildi',
        'bad:Bekor qilindi',
      ]);
  });
});
