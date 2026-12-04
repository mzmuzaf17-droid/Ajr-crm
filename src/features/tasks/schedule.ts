import { fromLocal, localDateISO, time } from '@/lib/format';

export type Bucket = 'overdue' | 'today' | 'later';
export const TASK_BUCKETS = ['overdue', 'today', 'later'] as const;
export const TASK_PAGE_SIZE = 150;

export function taskPage(raw: unknown, total: number) {
  const page = typeof raw === 'string' && /^\d+$/.test(raw) ? Number(raw) : 1;
  return Math.max(1, Math.min(Math.ceil(total / TASK_PAGE_SIZE), page));
}

/** Parse the form's wall-clock date and time in Tashkent, regardless of browser locale. */
export function taskDue(day: string, hm: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hm)) return null;
  const at = fromLocal(day, hm);
  if (!Number.isFinite(at.getTime()) || localDateISO(at) !== day || time(at) !== hm || at.getTime() <= now) return null;
  return at.toISOString();
}
