import { expect, it } from 'vitest';
import { taskDue, taskPage } from './schedule';

it('uses Tashkent dates across UTC midnight and rejects nonexistent or past local times', () => {
  const now = Date.parse('2026-12-04T18:59:00Z');
  expect(taskDue('2026-12-05', '00:07', now)).toBe('2026-12-04T19:07:00.000Z');
  expect(taskDue('2026-12-04', '23:58', now)).toBeNull();
  expect(taskDue('2027-02-29', '10:00', now)).toBeNull();
  expect(taskDue('2026-12-05', '24:00', now)).toBeNull();
});

it('clamps a requested page if asynchronous removals leave fewer cards', () => {
  expect(taskPage('2', 151)).toBe(2);
  expect(taskPage('2', 150)).toBe(1);
  expect(taskPage('99999999999999999999999999999', 301)).toBe(3);
  expect(taskPage(['2'], 301)).toBe(1);
  expect(taskPage('2', 0)).toBe(1);
});
