import { describe, expect, it } from 'vitest';
import { filterQuery, filterSql, operatorList, parseFilter } from './filters';

const TAG = '11111111-2222-4333-8444-555555555555';

describe('lead filters (S18; AC-100, AC-102, AC-105)', () => {
  it('filters by tag and keeps it in the query string', () => {
    const f = parseFilter({ teg: TAG, etap: 'callback', q: 'Ali' });
    expect(f.tag).toBe(TAG);
    const { where, params } = filterSql(f);
    expect(where).toContain('v.id in (select lt.lead_id from public.lead_tags lt where lt.tag_id = $');
    expect(params).toContain(TAG);
    expect(new URLSearchParams(filterQuery(f)).get('teg')).toBe(TAG);
  });

  it('ignores a malformed tag id', () => {
    expect(parseFilter({ teg: 'x; drop table leads' }).tag).toBeNull();
  });

  it('operator list: always own leads, numbered params, list order with a stable tie-breaker', () => {
    const l = operatorList({ v: 'royxat', etap: 'new', q: 'Ali' });
    expect(l.view).toBe('royxat');
    expect(l.where).toMatch(/^where v\.assigned_to = auth\.uid\(\) and /);
    expect(l.where).toContain('v.stage::text = $1');
    expect(l.params).toEqual(['new', 'Ali']);
    expect(l.order).toBe('v.is_open desc, v.next_task_at nulls last, v.last_activity_at desc, v.id');
  });

  it('operator kanban: open leads plus the last 7 days of closed ones', () => {
    const k = operatorList({ v: 'kanban' });
    expect(k.view).toBe('kanban');
    expect(k.where).toContain(`(v.stage in ('new', 'no_answer', 'callback') or v.closed_at > now() - interval '7 days')`);
    expect(k.order).toBe('coalesce(v.next_task_at, v.last_activity_at), v.id');
  });

  it('operator filters never take operator or room from the URL', () => {
    const l = operatorList({ v: 'royxat', operator: TAG, xona: TAG });
    expect(l.params).toEqual([]);
    expect(l.query).toBe('v=royxat');
  });

  it('round-trips through the card link (?from=) so ‹ › use the same filter and order (AC-102)', () => {
    const a = operatorList({ v: 'kanban', teg: TAG, q: 'Ali' });
    const b = operatorList(Object.fromEntries(new URLSearchParams(a.query)));
    expect(b).toEqual(a);
  });
});

describe('one-click presets (S19, AC-113)', () => {
  it('parses and keeps state and period presets', () => {
    const f = parseFilter({ holat: 'vazifasiz', davr: '7' });
    expect(f.state).toBe('vazifasiz');
    expect(f.period).toBe('7');
    const q = new URLSearchParams(filterQuery(f));
    expect(q.get('holat')).toBe('vazifasiz');
    expect(q.get('davr')).toBe('7');
    expect(parseFilter({ holat: 'x', davr: '99' })).toMatchObject({ state: null, period: null });
  });
  it('builds table-safe SQL for each preset', () => {
    expect(filterSql(parseFilter({ holat: 'vazifasiz' })).where).toContain("not exists (select 1 from public.tasks t where t.lead_id = v.id and t.status = 'open')");
    expect(filterSql(parseFilter({ holat: 'kechikkan' })).where).toContain('t.due_at < now()');
    expect(filterSql(parseFilter({ davr: 'bugun' })).where).toContain("= (now() at time zone 'Asia/Tashkent')::date");
    expect(filterSql(parseFilter({ davr: '30' })).where).toContain("- 29");
    expect(filterSql(parseFilter({ davr: '30' })).params).toEqual([]);
  });
});
