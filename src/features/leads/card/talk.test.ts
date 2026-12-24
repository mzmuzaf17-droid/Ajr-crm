import { describe, expect, it } from 'vitest';
import {
  atQuery,
  colleagues,
  matchColleagues,
  mentionsIn,
  shows,
  splitText,
  threads,
  unclearName,
  type StaffRow,
  type TalkDay,
  type TalkItem,
} from './talk';

const row = (
  id: string,
  name: string,
  role: StaffRow['role'],
  rop: string | null = null,
  my_room = false,
): StaffRow => ({
  id,
  name,
  role,
  rop,
  my_room,
});
const staff = colleagues([
  row('k', 'Kamola Nazarova', 'operator', 'Dilnoza Xo‘ja', true),
  row('d', 'Dilnoza Xo‘ja', 'rop', null, true),
  row('a1', 'Asadullo Aliyev', 'operator', 'Muxlisa Rahim'),
  row('a2', 'Asadullo Vohidov', 'operator', 'Ravshan Olim'),
  row('m', 'Muxlisa Rahim', 'rop'),
  row('az', 'Aziz Aliyev', 'operator', 'Ravshan Olim'),
  row('aza', 'Aziza Karim', 'operator', 'Ravshan Olim'),
  row('adm', 'Muzaffar (admin)', 'admin'),
]);
const tag = (id: string) => staff.find((s) => s.id === id)!.tag;

describe('colleagues', () => {
  it('uses the first name, and the ROP when two people share it', () => {
    expect(tag('k')).toBe('Kamola');
    expect(tag('a1')).toBe('Asadullo (ROP Muxlisa)');
    expect(tag('a2')).toBe('Asadullo (ROP Ravshan)');
    expect(staff.map((s) => s.sub)).toContain('ROP Dilnoza');
    expect(staff.find((s) => s.id === 'adm')).toMatchObject({ name: 'Muzaffar', sub: 'Admin' });
  });
  it('falls back to the full name for two of the same name with one ROP', () => {
    const two = colleagues([
      row('1', 'Sardor Aliyev', 'operator', 'Bobur Q'),
      row('2', 'Sardor Vali', 'operator', 'Bobur Q'),
    ]);
    expect(two.map((t) => t.tag)).toEqual(['Sardor Aliyev', 'Sardor Vali']);
  });
});

describe('"@" while typing', () => {
  it('opens only after a space or at the start', () => {
    expect(atQuery('@', 1)).toBe('');
    expect(atQuery('Salom @Ka', 9)).toBe('Ka');
    expect(atQuery('Salom @Ka bor', 9)).toBe('Ka');
    expect(atQuery('Salom @Ka bor', 13)).toBeNull();
    expect(atQuery('a@b', 3)).toBeNull();
  });
  it('finds by name, then by the ROP; my room first', () => {
    expect(
      matchColleagues(staff, '')
        .slice(0, 2)
        .map((c) => c.id),
    ).toEqual(['k', 'd']);
    expect(matchColleagues(staff, 'mu').map((c) => c.id)).toEqual(['m', 'adm', 'a1']);
    expect(matchColleagues(staff, 'yoq')).toEqual([]);
  });
});

describe('mentions in a text', () => {
  it('takes whole names only', () => {
    expect(mentionsIn('@Aziza keling', staff).map((m) => m.id)).toEqual(['aza']);
    expect(
      mentionsIn('@Aziz, @Kamola', staff)
        .map((m) => m.id)
        .sort(),
    ).toEqual(['az', 'k']);
    expect(mentionsIn('@Asadullo (ROP Ravshan) qarang', staff).map((m) => m.id)).toEqual(['a2']);
  });
  it('asks when the typed name belongs to two people', () => {
    expect(unclearName('@Asadullo qarang', staff)).toBe('Asadullo');
    expect(unclearName('@Asadullo (ROP Ravshan) qarang', staff)).toBeNull();
    expect(unclearName('@Kamola qarang', staff)).toBeNull();
  });
  it('splits the text for the screen', () => {
    const tags = [
      { id: 'a2', tag: 'Asadullo (ROP Ravshan)' },
      { id: 'k', tag: 'Kamola' },
    ];
    expect(splitText('Xo‘p. @Kamola va @Asadullo (ROP Ravshan) ko‘ring', tags, 'k')).toEqual([
      { text: 'Xo‘p. ' },
      { text: '@Kamola', kind: 'me' },
      { text: ' va ' },
      { text: '@Asadullo', kind: 'tag' },
      { text: ' ROP Ravshan', kind: 'soft' },
      { text: ' ko‘ring' },
    ]);
    expect(splitText('@Kamola', [], 'k')).toEqual([{ text: '@Kamola' }]);
  });
});

const by = { id: 'x', name: 'X', initial: 'X', kind: 'op', role: '', tag: 'X' } as const;
const msg = (id: number, replyTo: number | null = null): TalkItem => ({
  type: 'msg',
  id,
  time: '10:00',
  by,
  text: `m${id}`,
  tags: [],
  replyTo,
});
const line = (id: number, quiet = false): TalkItem => ({
  type: 'line',
  id,
  time: '10:00',
  text: 'l',
  about: 'change',
  quiet,
});

describe('threads', () => {
  it('nests answers in an unbroken chain and quotes the others', () => {
    const days: TalkDay[] = [
      { day: 'Kecha', items: [msg(1), line(2), msg(3, 1), msg(4, 3), msg(5), msg(6, 1)] },
      { day: 'Bugun', items: [msg(7, 5), msg(8, 7)] },
    ];
    const t = threads(days, days);
    expect(t.get(1)).toMatchObject({ nest: false, root: true, more: false, far: null });
    expect(t.get(3)).toMatchObject({ nest: true, more: true });
    expect(t.get(4)).toMatchObject({ nest: true, more: false });
    expect(t.get(6)).toMatchObject({ nest: false });
    expect(t.get(6)?.far?.id).toBe(1);
    expect(t.get(7)?.far?.id).toBe(5);
    expect(t.get(7)?.root).toBe(true);
    expect(t.get(8)?.nest).toBe(true);
  });
  it('an answer to something no longer loaded stands alone', () => {
    const days: TalkDay[] = [{ day: 'Bugun', items: [msg(9, 1)] }];
    expect(threads(days, days).get(9)).toEqual({ nest: false, root: false, more: false, far: null });
  });
});

describe('filters', () => {
  it('keeps small print out of "Hammasi"', () => {
    expect(shows('all', line(1))).toBe(true);
    expect(shows('all', line(1, true))).toBe(false);
    expect(shows('changes', line(1, true))).toBe(true);
    expect(shows('notes', line(1))).toBe(false);
    expect(shows('notes', msg(1))).toBe(true);
  });
});
