import { localDateISO } from './format';

/** Period buttons of the report pages (Analitika, Reklama): `?davr=…`, or own days `?dan=…&gacha=…`. */
export const PERIODS = [
  ['bugun', 'Bugun'],
  ['hafta', '7 kun'],
  ['oy', 'Shu oy'],
  ['30', '30 kun'],
] as const;

/** A day of the calendar: "2026-02-31" is not one (`Date` would quietly make it 3 March). */
const isDay = (s: string | undefined): s is string => {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
};

export function periodRange(
  sp: Record<string, string | undefined>,
  now: Date = new Date(),
): { from: string; to: string; key: string } {
  const today = localDateISO(now);
  const back = (n: number) => localDateISO(new Date(now.getTime() - n * 86400_000));
  if (isDay(sp.dan) && isDay(sp.gacha) && sp.dan <= sp.gacha) return { from: sp.dan, to: sp.gacha, key: 'tanlov' };
  switch (sp.davr) {
    case 'bugun':
      return { from: today, to: today, key: 'bugun' };
    case 'hafta':
      return { from: back(6), to: today, key: 'hafta' };
    case '30':
      return { from: back(29), to: today, key: '30' };
    default:
      return { from: `${today.slice(0, 8)}01`, to: today, key: 'oy' };
  }
}
