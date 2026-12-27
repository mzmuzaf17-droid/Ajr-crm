import { expect, it } from 'vitest';
import { nextInQueue } from './next';

const t = (id: string, bucket: 'overdue' | 'today' | 'later', lead: string | null = id) => ({
  id,
  bucket,
  lead_id: lead,
});
const list = [t('a', 'overdue'), t('b', 'overdue'), t('c', 'today', 'a'), t('d', 'today'), t('e', 'later')];
const next = (id: string, finished?: boolean) => nextInQueue(list, id, finished)?.id;

it('goes on by time and comes back to those passed over before the coming days', () => {
  expect(next('a')).toBe('b');
  expect(next('b')).toBe('c');
  expect(next('d')).toBe('a');
  expect(next('e')).toBe('a');
});

it('a finished client does not come up again with another call', () => {
  expect(next('b', true)).toBe('c');
  expect(nextInQueue([t('a', 'overdue'), t('c', 'today', 'a'), t('e', 'later')], 'a', true)?.id).toBe('e');
});

it('personal tasks are not one client', () => {
  expect(nextInQueue([t('x', 'today', null), t('y', 'today', null)], 'x', true)?.id).toBe('y');
});

it('nothing left', () => {
  expect(nextInQueue([t('a', 'today')], 'a')).toBeNull();
  expect(nextInQueue([t('e', 'later'), t('f', 'later')], 'e')?.id).toBe('f');
});
