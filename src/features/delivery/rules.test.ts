import { describe, expect, it } from 'vitest';
import {
  DELIVERY_LABEL,
  orderActions,
  orderStatus,
  orderStep,
  pathSteps,
  RETURN_REASON_LABEL,
  RETURN_REASONS,
  type OrderStep,
} from './rules';

describe('zakaz yo‘li (B1.4)', () => {
  it('says where the order is', () => {
    expect(orderStep('waiting', null)).toBe('waiting');
    expect(orderStep('rejected', null)).toBe('rejected');
    expect(orderStep('ok', null)).toBe('give');
    expect(orderStep('ok', 'with_courier')).toBe('way');
    expect(orderStep('ok', 'delivered')).toBe('won');
    expect(orderStep('ok', 'returned')).toBe('lost');
    // Canceled before the ROP looked at it.
    expect(orderStep('waiting', 'canceled')).toBe('canceled');
    expect(orderStatus({ approval: 'waiting', state: null })).toBe('ROP tasdig‘i kutilmoqda');
    expect(orderStatus({ approval: 'rejected', state: null, fix: 'address' })).toBe('ROP qaytardi: manzil');
    expect(orderStatus({ approval: 'ok', state: 'with_courier', courier: 'Bekzod' })).toBe('Kuryerda, Bekzod');
    expect(orderStatus({ approval: 'ok', state: 'returned', reason: 'not_home' })).toBe('Atkaz: uyda yo‘q');
  });

  it('gives buttons only to the one whose turn it is, the same as the functions in Postgres', () => {
    const next = (role: Parameters<typeof orderActions>[1]) =>
      Object.fromEntries(
        (['waiting', 'rejected', 'give', 'way', 'won', 'lost', 'canceled'] as OrderStep[]).map((s) => [
          s,
          orderActions(s, role).next.join(' '),
        ]),
      );
    expect(next('operator')).toEqual({
      waiting: '',
      rejected: 'fix',
      give: '',
      way: '',
      won: '',
      lost: 'fix',
      canceled: '',
    });
    expect(next('rop')).toMatchObject({ waiting: 'reject approve', rejected: 'fix', give: '', way: '', lost: 'fix' });
    expect(next('logistics')).toEqual({
      waiting: '',
      rejected: '',
      give: 'give',
      way: 'lost won',
      won: '',
      lost: 'give',
      canceled: '',
    });
    expect(next('admin')).toMatchObject({ waiting: 'reject approve', give: 'give', way: 'lost won', lost: 'fix give' });
    expect(orderActions('won', 'admin').more).toEqual(['undo']);
    expect(orderActions('won', 'rop').more).toEqual([]);
    expect(orderActions('way', 'admin').more).toEqual([]);
    expect(orderActions('give', 'rop').more).toEqual(['take_back', 'cancel']);
    expect(orderActions('waiting', 'operator').more).toEqual(['fix']);
  });

  it('draws three steps', () => {
    const texts = { approved: 'Bobur, 11:05', day: '24-dekabr', money: '800 000 so‘m' };
    const base = { approval: 'ok', state: null, fix: null, reason: null, courier_name: null } as const;
    const look = (o: object, role: 'operator' | 'rop' | 'logistics' = 'operator') =>
      pathSteps({ ...base, ...o }, role, texts).map((s) => `${s.name}|${s.detail}|${s.look}`);
    expect(look({ approval: 'waiting' }, 'rop')).toEqual([
      'ROP tasdig‘i|Sizni kutmoqda|now',
      'Kuryerga berish|Logistika|next',
      'Natija|Uspeshka yoki Atkaz|next',
    ]);
    expect(look({ approval: 'rejected', fix: 'total' })[0]).toBe('ROP qaytardi|Tuzatish: summa|bad');
    expect(look({ state: 'with_courier', courier_name: 'Bekzod' })).toEqual([
      'ROP tasdiqladi|Bobur, 11:05|done',
      'Kuryerga berildi|Bekzod, 24-dekabr|done',
      'Natija|Logistika belgilaydi|now',
    ]);
    expect(look({ state: 'delivered', courier_name: 'Bekzod' })[2]).toBe('Uspeshka|800 000 so‘m olindi|won');
    expect(look({ state: 'returned', reason: 'refused' })[2]).toBe('Atkaz|Rad etdi|bad');
    expect(look({ state: 'canceled' })).toEqual([]);
  });

  it('has Uzbek labels and the agreed return reasons', () => {
    expect(DELIVERY_LABEL).toMatchObject({ delivered: 'Uspeshka', returned: 'Atkaz' });
    expect(RETURN_REASONS).toEqual(['refused', 'not_home', 'phone_off', 'wrong_address', 'changed_mind', 'other']);
    expect(RETURN_REASON_LABEL.not_home).toBe('Uyda yo‘q');
  });
});
