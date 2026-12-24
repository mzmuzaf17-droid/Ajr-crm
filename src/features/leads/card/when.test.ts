import { describe, expect, it } from 'vitest';
import { dueOf, inAnHour, quickTimes, tomorrow } from './when';

// 23:40 in Tashkent: "+1 soat" is already the next day there.
const NOW = new Date('2026-12-24T18:40:00Z');

describe('time of a task', () => {
  it('ready times are Tashkent days', () => {
    expect(quickTimes(NOW).map((q) => [q.label, q.day, q.time])).toEqual([
      ['+1 soat', '2026-12-25', '00:40'],
      ['Ertaga', '2026-12-25', '10:00'],
      ['+3 kun', '2026-12-27', '10:00'],
    ]);
    expect(dueOf(tomorrow(NOW), NOW)).toEqual({ due: '2026-12-25T05:00:00.000Z' });
    expect(dueOf(inAnHour(NOW), NOW)).toEqual({ due: '2026-12-24T19:40:00.000Z' });
  });
  it('takes a typed hour and says what is wrong with it', () => {
    const at = (time: string, day = '2026-12-26') => dueOf({ day, time, none: false }, NOW);
    expect(at('9').due).toBe('2026-12-26T04:00:00.000Z');
    expect(at('1430').due).toBe('2026-12-26T09:30:00.000Z');
    expect(at('25:70').error).toBe('Soatni 10:30 kabi yozing');
    expect(at('').error).toBe('Soatni 10:30 kabi yozing');
    expect(at('10:00', '2026-12-24').error).toBe('Bu vaqt o‘tib ketgan');
    expect(dueOf({ day: '', time: '', none: true }, NOW)).toEqual({});
  });
});
