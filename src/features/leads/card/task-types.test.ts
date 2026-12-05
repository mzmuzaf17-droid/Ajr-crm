import { describe, expect, it } from 'vitest';
import { TASK_TYPES, taskTitle } from './task-types';

describe('task title from the composer', () => {
  it('uses the type name when no text is written', () => {
    expect(taskTitle('call', '')).toEqual({ ok: true, title: 'Qo‘ng‘iroq qilish' });
    expect(taskTitle('call', '   ')).toEqual({ ok: true, title: 'Qo‘ng‘iroq qilish' });
  });

  it('adds the written text after the type name', () => {
    expect(taskTitle('message', '  Narxni yuborish ')).toEqual({ ok: true, title: 'Xabar yozish — Narxni yuborish' });
  });

  it('"Boshqa" needs text and uses it alone', () => {
    expect(taskTitle('other', '')).toEqual({ ok: false, error: 'Vazifa matnini yozing' });
    expect(taskTitle('other', 'Hujjatni tekshirish')).toEqual({ ok: true, title: 'Hujjatni tekshirish' });
  });

  it('keeps the title within the database limit', () => {
    const r = taskTitle('message', 'a'.repeat(400));
    expect(r.ok && r.title.length).toBe(200);
  });

  it('lists the call task first (the default)', () => {
    expect(TASK_TYPES[0]![0]).toBe('call');
  });
});
