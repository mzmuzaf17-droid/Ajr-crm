import { TZ } from './format';

const hourOf = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' });

/** The greeting of the sign-in page, by the hour in Tashkent. */
export function greeting(at: Date = new Date()) {
  const hour = Number(hourOf.format(at));
  if (hour >= 5 && hour < 11) return 'Xayrli tong';
  if (hour >= 11 && hour < 18) return 'Xayrli kun';
  return 'Xayrli kech';
}
