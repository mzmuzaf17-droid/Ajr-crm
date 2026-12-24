/** The time of a task (U36): a ready time, or any day from the calendar with an hour typed by hand. */
import { parseTime } from '@/lib/calendar';
import { fromLocal, localDateISO, time } from '@/lib/format';

export interface When {
  /** "YYYY-MM-DD", Tashkent */
  day: string;
  /** as typed: "10:30", "9", "1430" */
  time: string;
  /** "Kerak emas": no next call */
  none: boolean;
}

const HOUR = 3600_000;

export function quickTimes(now: Date): { key: string; label: string; day: string; time: string }[] {
  const soon = new Date(now.getTime() + HOUR);
  const day = (n: number) => localDateISO(new Date(now.getTime() + n * 24 * HOUR));
  return [
    { key: 'hour', label: '+1 soat', day: localDateISO(soon), time: time(soon) },
    { key: 'tomorrow', label: 'Ertaga', day: day(1), time: '10:00' },
    { key: 'three', label: '+3 kun', day: day(3), time: '10:00' },
  ];
}

const pick = (now: Date, i: number): When => {
  const { day, time: t } = quickTimes(now)[i]!;
  return { day, time: t, none: false };
};
export const inAnHour = (now: Date) => pick(now, 0);
export const tomorrow = (now: Date) => pick(now, 1);

/** The chosen instant, or what is wrong with it in the user's words. Both are empty for "Kerak emas". */
export function dueOf(w: When, now: Date): { due?: string; error?: string } {
  if (w.none) return {};
  const t = parseTime(w.time);
  if (!w.day || !t) return { error: 'Soatni 10:30 kabi yozing' };
  const at = fromLocal(w.day, t);
  return at.getTime() < now.getTime() ? { error: 'Bu vaqt o‘tib ketgan' } : { due: at.toISOString() };
}
