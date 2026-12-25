import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import type { CustomerOrder, EventRow } from '../queries';
import { buildFeed, dayLabel, withLate } from './feed';
import type { Colleague, TalkChange } from './talk';

const NOW = new Date('2026-12-24T05:32:00Z');
const staff: Colleague[] = [
  { id: 'k', name: 'Kamola', tag: 'Kamola', sub: 'ROP Dilnoza', ropName: 'Dilnoza', mine: true },
  { id: 'd', name: 'Dilnoza', tag: 'Dilnoza', sub: 'ROP', ropName: null, mine: true },
];
let n = 0;
const ev = (kind: string, o: Partial<EventRow> = {}): EventRow => ({
  id: ++n,
  kind,
  from_stage: null,
  to_stage: null,
  note: null,
  data: null,
  created_at: new Date('2026-12-24T05:00:00Z'),
  actor_id: 'me',
  actor_name: 'Malika Karim',
  actor_role: 'operator',
  pinned_at: null,
  reply_to: null,
  ...o,
});
const feed = (events: EventRow[], orders: CustomerOrder[] = [], summaries = {}) =>
  buildFeed({ events, me: 'me', staff, source: 'Instagram forma', orders, summaries, now: NOW });
const text = (e: EventRow) => {
  const x = feed([e])[0]!.items[0]!;
  return x.type === 'line' ? x.text : x.type;
};

describe('card feed', () => {
  it('groups by day in Tashkent', () => {
    const days = feed([
      ev('created', {
        created_at: new Date('2026-12-06T21:29:00Z'),
        actor_id: null,
        actor_name: null,
        actor_role: null,
      }),
      ev('note', { created_at: new Date('2026-12-23T11:40:00Z'), note: 'x' }),
      ev('note', { note: 'y' }),
    ]);
    expect(days.map((d) => d.day)).toEqual(['7-dekabr', 'Kecha', 'Bugun']);
    expect(days[0]!.items[0]).toMatchObject({ time: '02:29', text: 'Lid keldi, Instagram forma' });
    expect(dayLabel('2025-12-24T05:00:00Z', NOW)).toBe('24-dekabr 2025');
  });
  const change = (e: EventRow) => feed([e])[0]!.items[0] as TalkChange;
  it('a stage change is a box with before and after', () => {
    expect(
      change(ev('stage', { from_stage: 'new', to_stage: 'consulting', data: { due_at: '2026-12-25T05:00:00Z' } })),
    ).toMatchObject({
      type: 'change',
      what: 'stage',
      rows: [{ label: 'Etap', before: 'Yangi lead', after: 'Maslahatlashadi' }],
      next: 'ertaga 10:00',
    });
    expect(change(ev('stage', { from_stage: 'callback', to_stage: 'callback' })).rows[0]!.after).toBe(
      'Qayta aloqa, yana',
    );
    expect(
      change(ev('stage', { from_stage: 'callback', to_stage: 'refused', data: { reason: 'expensive' }, note: 'x' })),
    ).toMatchObject({ rows: [{ after: 'Atkaz, Qimmat' }], note: 'x' });
    expect(change(ev('assigned', { note: 'Kamola', data: { from: 'd', to: 'k', reason: 'Ta’til' } }))).toMatchObject({
      what: 'owner',
      rows: [{ label: 'Mas’ul', before: 'Dilnoza', after: 'Kamola' }],
      note: 'Ta’til',
    });
    expect(text(ev('call', { data: { status: 'no_answer', direction: 'out' } }))).toBe(
      'Qo‘ng‘iroq: javob bermadi, Siz',
    );
  });
  it('edited fields: both values for the address, only the name of a health answer', () => {
    expect(
      change(
        ev('edited', { data: { region: 'Navoiy', changes: { region: ['Buxoro', 'Navoiy'], address: ['A', null] } } }),
      ).rows,
    ).toEqual([
      { label: 'Viloyat', before: 'Buxoro', after: 'Navoiy' },
      { label: 'Ko‘cha, uy', before: 'A', after: '' },
    ]);
    expect(
      change(ev('edited', { note: 'Mijoz anketasi yangilandi', data: { fields: ['age', 'gender', 'allergy'] } })).rows,
    ).toEqual([
      { label: 'Yoshi, jinsi', before: null, after: 'yangilandi' },
      { label: 'Allergiya', before: null, after: 'yangilandi' },
    ]);
    // Written before the history kept both values.
    expect(change(ev('edited', { data: { region: 'Navoiy' } })).rows).toEqual([
      { label: 'Viloyat', before: null, after: 'Navoiy' },
    ]);
    expect(change(ev('edited', { note: 'Mijoz anketasi yangilandi' })).rows[0]!.label).toBe('Anketa');
    expect(change(ev('edited', { data: { contact: 'Aziz', action: 'added' } })).rows).toEqual([
      { label: 'Kontakt', before: '', after: 'Aziz' },
    ]);
  });
  it('an edit that changed nothing is not shown', () => {
    expect(feed([ev('edited', { data: { changes: {} } }), ev('edited', { data: { fields: [] } })])).toEqual([]);
  });
  it('edits of one person in a row are one box', () => {
    const at = (m: number) => new Date(NOW.getTime() - m * 60_000);
    const edit = (m: number, changes: object, o: Partial<EventRow> = {}) =>
      ev('edited', { created_at: at(m), data: { changes }, ...o });
    const items = feed([
      edit(30, { region: ['', 'Buxoro'] }),
      ev('phone_viewed', { created_at: at(29), data: { copy: true } }),
      edit(28, { district: [null, 'Buxoro shahri'] }),
      edit(27, { region: ['Buxoro', 'Navoiy'] }),
      // Too late, another person, or something between: a new box.
      edit(10, { address: [null, 'A'] }),
      edit(9, { address: ['A', 'B'] }, { actor_id: 'k', actor_name: 'Kamola' }),
      ev('note', { created_at: at(8), note: 'x' }),
      edit(7, { address: ['B', 'C'] }, { actor_id: 'k', actor_name: 'Kamola' }),
      edit(6, { address: ['C', 'B'] }, { actor_id: 'k', actor_name: 'Kamola' }),
    ])[0]!.items;
    const boxes = items.filter((x): x is TalkChange => x.type === 'change');
    expect(boxes.map((x) => x.rows.map((r) => `${r.label}: ${r.before} > ${r.after}`))).toEqual([
      ['Viloyat:  > Navoiy', 'Shahar, tuman:  > Buxoro shahri'],
      ['Ko‘cha, uy:  > A'],
      ['Ko‘cha, uy: A > B'],
    ]);
  });
  it('tasks: set, moved, closed with the result', () => {
    expect(
      feed([ev('task_created', { note: 'Narxini aytish', data: { due_at: '2026-12-25T05:00:00Z', to: 'd' } })])[0]!
        .items[0],
    ).toMatchObject({ type: 'task', state: 'set', title: 'Narxini aytish', due: 'ertaga 10:00', to: 'Dilnoza' });
    expect(
      feed([
        ev('task_created', {
          note: 'Vazifa vaqti o‘zgardi',
          data: { due_at: '2026-12-25T05:00:00Z', from: 'x', title: 'callback' },
        }),
      ])[0]!.items[0],
    ).toMatchObject({ state: 'moved', title: 'Qayta qo‘ng‘iroq' });
    // The time the client was promised stays on the line, also when the system moves the call (18.4).
    expect(
      feed([
        ev('task_created', {
          note: 'Vazifa vaqti o‘zgardi',
          data: { due_at: '2026-12-24T06:00:00Z', from: '2026-12-25T05:00:00Z', title: 'callback' },
        }),
      ])[0]!.items[0],
    ).toMatchObject({ state: 'moved', from: 'ertaga 10:00', due: 'bugun 11:00' });
    expect(
      feed([
        ev('task_done', { note: 'call', data: { result: 'no_answer', comment: 'Band', next: '2026-12-24T09:30:00Z' } }),
      ])[0]!.items[0],
    ).toMatchObject({
      state: 'done',
      title: 'Qo‘ng‘iroq qilish',
      result: 'no_answer',
      note: 'Band',
      next: 'bugun 14:30',
      by: { name: 'Siz', full: 'Malika Karim' },
    });
  });
  it('a late task stands in the talk at the time it was due, also on a day with no other entries', () => {
    const days = feed([ev('note', { note: 'a' }), ev('note', { created_at: NOW, note: 'b' })]);
    const all = withLate(
      days,
      [
        { title: 'Bugungi', due: '2026-12-24T05:20:00Z' },
        { title: 'Kechagi', due: '2026-12-23T05:20:00Z' },
        { title: 'Keyingi', due: '2026-12-24T06:20:00Z' },
      ],
      NOW,
    );
    expect(all.map((d) => [d.day, d.items.map((x) => x.type)])).toEqual([
      ['Kecha', ['late']],
      ['Bugun', ['msg', 'late', 'msg']],
    ]);
    expect(all[1]!.items[1]).toMatchObject({ title: 'Bugungi', late: '12 daq', time: '10:20' });
    expect(withLate(days, [], NOW)).toBe(days);
  });
  it('knows who wrote, also when the colleague left', () => {
    const [d] = feed([
      ev('note', { actor_id: 'k', actor_name: 'Kamola Nazarova', note: 'a' }),
      ev('note', { actor_id: 'd', actor_name: 'Dilnoza X', actor_role: 'rop', note: 'b' }),
      ev('note', { actor_id: 'gone', actor_name: 'Sardor Y', note: 'c' }),
    ]);
    expect(d!.items.map((x) => (x.type === 'msg' ? [x.by.name, x.by.role, x.by.kind, x.by.tag] : null))).toEqual([
      ['Kamola', 'ROP Dilnoza', 'op', 'Kamola'],
      ['Dilnoza', 'ROP', 'rop', 'Dilnoza'],
      ['Sardor', 'Operator', 'op', null],
    ]);
  });
  it('puts the short summary on its call', () => {
    const [d] = feed(
      [ev('call', { data: { status: 'answered', duration: 760, call_id: 'c1', recording_url: 'https://x/r.mp3' } })],
      [],
      {
        c1: {
          rows: [
            ['Muammosi', 'Bosimi', 0],
            ['Javobi', 'Qimmat', 220],
            ['Keyingi qadam', 'Kechqurun'],
          ],
        },
      },
    );
    expect(d!.items[0]).toMatchObject({
      type: 'call',
      secs: 760,
      audio: 'https://x/r.mp3',
      summary: [{ at: 0 }, { at: 220 }, { at: 570, text: 'Kechqurun' }],
    });
  });
  it('shows an order with its lines and address', () => {
    const o = {
      id: 'o1',
      lead_id: 'l',
      at: NOW,
      total: 800000,
      address: 'Qashqadaryo, Qarshi shahri',
      delivery_date: '2026-12-25',
      delivery_state: null,
      items: [{ name: 'AJR Sedana Women', qty: 2 }],
    } as unknown as CustomerOrder;
    expect(feed([ev('order', { data: { total: 800000, order_id: 'o1' } })], [o])[0]!.items[0]).toMatchObject({
      type: 'order',
      sum: money(800000),
      items: 'AJR Sedana Women × 2',
      place: 'Qashqadaryo, Qarshi shahri, 25-dekabr',
    });
  });
});
