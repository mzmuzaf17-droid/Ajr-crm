import { describe, expect, it } from 'vitest';
import { money } from '@/lib/format';
import type { CustomerOrder, EventRow } from '../queries';
import { buildFeed, dayLabel } from './feed';
import type { Colleague } from './talk';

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
  it('writes changes as short lines', () => {
    expect(text(ev('stage', { from_stage: 'new', to_stage: 'consulting' }))).toBe('Yangi lead → Maslahatlashadi, Siz');
    expect(text(ev('stage', { from_stage: 'callback', to_stage: 'callback' }))).toBe('Qayta aloqa, yana, Siz');
    expect(text(ev('stage', { from_stage: 'callback', to_stage: 'refused', data: { reason: 'expensive' } }))).toBe(
      'Qayta aloqa → Atkaz, Qimmat, Siz',
    );
    expect(text(ev('task_done', { note: 'Narxini aytish' }))).toBe('Vazifa yopildi: Narxini aytish, Siz');
    expect(text(ev('task_done', { note: 'callback' }))).toBe('Vazifa yopildi: Qayta qo‘ng‘iroq, Siz');
    expect(text(ev('assigned', { note: 'Kamola', data: { from: 'd', to: 'k', reason: 'Ta’til' } }))).toBe(
      'Mas’ul: Dilnoza → Kamola, Ta’til, Siz',
    );
    expect(text(ev('call', { data: { status: 'no_answer', direction: 'out' } }))).toBe(
      'Qo‘ng‘iroq: javob bermadi, Siz',
    );
  });
  it('a task closed with words is a message', () => {
    expect(feed([ev('task_done', { note: 'Narxini aytish', data: { comment: 'Aytdim' } })])[0]!.items[0]).toMatchObject(
      {
        type: 'msg',
        done: 'Narxini aytish',
        text: 'Aytdim',
        by: { name: 'Siz', kind: 'me' },
      },
    );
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
