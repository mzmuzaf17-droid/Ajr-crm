import { fromLocal, localDateISO } from '@/lib/format';

export type QuickDue = '1h' | 'evening' | 'tomorrow' | '3days';

/** Quick next-call times in Asia/Tashkent. Returns an ISO instant. */
export function quickDue(kind: QuickDue, now: Date = new Date()): string {
  if (kind === '1h') return new Date(now.getTime() + 3600_000).toISOString();
  const today = localDateISO(now);
  const plus = (days: number) => localDateISO(new Date(now.getTime() + days * 86400_000));
  if (kind === 'evening') {
    const t = fromLocal(today, '18:00');
    return (t.getTime() > now.getTime() + 15 * 60_000 ? t : new Date(now.getTime() + 3600_000)).toISOString();
  }
  if (kind === 'tomorrow') return fromLocal(plus(1), '10:00').toISOString();
  return fromLocal(plus(3), '10:00').toISOString();
}
