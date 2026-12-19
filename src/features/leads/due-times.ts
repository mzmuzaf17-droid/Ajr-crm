import { fromLocal, localDateISO } from '@/lib/format';

export type QuickDue = '1h' | 'evening' | 'tomorrow' | '3days';

const CHOICES: [QuickDue, string][] = [
  ['1h', '1 soatdan keyin'],
  ['evening', 'Bugun 18:00'],
  ['tomorrow', 'Ertaga 10:00'],
  ['3days', '3 kundan keyin'],
];

/** Quick choices to show now: "Bugun 18:00" only while 18:00 is still 15+ minutes away (U22). */
export function quickChoices(now: Date = new Date()): [QuickDue, string][] {
  const evening = fromLocal(localDateISO(now), '18:00').getTime();
  return CHOICES.filter(([k]) => k !== 'evening' || evening > now.getTime() + 15 * 60_000);
}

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
