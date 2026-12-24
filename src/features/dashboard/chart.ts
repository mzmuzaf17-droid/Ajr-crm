import { money, number } from '@/lib/format';
import type { HomeSummary } from './home';

/** Pure maths of the "Savdo" chart: places in per cent of the plot, and the words around it. */
export type Period = 'day' | 'month' | 'year';
export interface Mark {
  /** 0 – 100 from the left */
  x: number;
  sum: number;
  tip: string;
}
export interface Label {
  x: number;
  text: string;
}
export interface Growth {
  up: boolean | null;
  value: string;
  than: string;
}
export interface Chart {
  total: number;
  growth: Growth | null;
  marks: Mark[];
  labels: Label[];
}

export const MONTH_NAMES = [
  'Yanvar',
  'Fevral',
  'Mart',
  'Aprel',
  'May',
  'Iyun',
  'Iyul',
  'Avgust',
  'Sentabr',
  'Oktabr',
  'Noyabr',
  'Dekabr',
];
const month = (n: number) => MONTH_NAMES[n - 1]!;
const low = (n: number) => month(n).toLowerCase();

/** "2,5 mln", "400 ming", "1,2 mlrd" */
export function compact(n: number): string {
  const short = (v: number, unit: string) => `${String(Number(v.toFixed(2))).replace('.', ',')} ${unit}`;
  if (n >= 1e9) return short(n / 1e9, 'mlrd');
  if (n >= 1e6) return short(n / 1e6, 'mln');
  if (n >= 1e3) return short(n / 1e3, 'ming');
  return number(n);
}

/** Five round levels, from 0 to just above the highest value. */
export function ticks(peak: number): number[] {
  const rough = Math.max(1000, peak / 4);
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find((f) => f * base >= rough)! * base;
  return [0, 1, 2, 3, 4].map((i) => i * step);
}

/** "18%", or "2,1 barobar" once it has doubled; null when there is nothing to compare with. */
export function change(from: number, to: number): { up: boolean | null; value: string } | null {
  if (from <= 0) return null;
  if (to >= 2 * from) return { up: true, value: `${String(Math.round((10 * to) / from) / 10).replace('.', ',')} barobar` };
  const pct = Math.round((100 * (to - from)) / from);
  return { up: pct === 0 ? null : pct > 0, value: `${Math.abs(pct)}%` };
}

const more = (up: boolean) => (up ? 'ko‘p' : 'kam');
const clock = (minute: number) => `${Math.floor(minute / 60)}:${String(minute % 60).padStart(2, '0')}`;

function dayChart({ total, before, points }: HomeSummary['day']): Chart {
  const first = points[0]!.minute;
  const span = points.at(-1)!.minute - first;
  const x = (m: number) => (span > 0 ? (100 * (m - first)) / span : 100);
  const hours = points.filter((p) => p.minute % 60 === 0);
  // Every hour, or every second / third one on a long day; the last one stays clear of the edge.
  const every = Math.ceil(hours.length / 8);
  const diff = total - before;
  return {
    total,
    growth:
      total === 0 && before === 0
        ? null
        : diff === 0
          ? { up: null, value: 'Kechagi shu paytdagidek', than: '' }
          : { up: diff > 0, value: money(Math.abs(diff)), than: `kechagi shu paytdan ${more(diff > 0)}` },
    marks: points.map((p) => ({ x: x(p.minute), sum: p.sum, tip: `${clock(p.minute)} gacha` })),
    labels: hours.filter((_, i) => i % every === 0).map((p) => ({ x: x(p.minute), text: clock(p.minute) })),
  };
}

function monthChart({ total, before, points }: HomeSummary['month'], m: number): Chart {
  const last = points.length;
  const x = (d: number) => (last > 1 ? (100 * (d - 1)) / (last - 1) : 100);
  const c = change(before, total);
  const short = low(m).slice(0, 3);
  // Two labels side by side need about three days of a full month between them.
  const gap = Math.max(1, last / 9);
  const shown = [1, ...(last > 7 ? [6, 12, 18, 24, 30] : [2, 3, 4, 5, 6])].filter((d) => d <= last - gap);
  return {
    total,
    growth: c && {
      ...c,
      than: c.up === null ? 'farq: o‘tgan oyning shu kuni bilan' : `o‘tgan oyning shu kunidan ${more(c.up)}`,
    },
    marks: points.map((p) => ({ x: x(p.day), sum: p.sum, tip: `${p.day}-${low(m)}gacha` })),
    labels: [...shown, last].map((d) => ({ x: x(d), text: d === 1 || d === last ? `${d}-${short}` : String(d) })),
  };
}

function yearChart({ total, points, first, last }: HomeSummary['year']): Chart {
  const c = first && last && first.month < last.month ? change(first.sum, last.sum) : null;
  const slot = (n: number) => (100 * (n - 0.5)) / 12;
  return {
    total,
    growth: c && { ...c, than: `${low(first!.month)}dan ${low(last!.month)}gacha` },
    marks: points.map((p) => ({ x: slot(p.month), sum: p.sum, tip: month(p.month) })),
    labels: MONTH_NAMES.map((n, i) => ({ x: slot(i + 1), text: n === 'Iyun' ? 'Iyn' : n === 'Iyul' ? 'Iyl' : n.slice(0, 3) })),
  };
}

export function chartOf(period: Period, h: Pick<HomeSummary, 'today' | 'day' | 'month' | 'year'>): Chart {
  if (period === 'day') return dayChart(h.day);
  return period === 'month' ? monthChart(h.month, Number(h.today.slice(5, 7))) : yearChart(h.year);
}
