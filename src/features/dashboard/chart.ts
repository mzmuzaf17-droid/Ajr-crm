import { WEEKDAYS_LONG, weekday } from '@/lib/calendar';
import { money, number } from '@/lib/format';
import type { HomeSummary } from './home';

/** Pure maths of the "Savdo" chart (U40): places in per cent of the plot, and the words around it. */
export type Period = 'day' | 'month' | 'year';
export interface Mark {
  /** 0 – 100 from the left */
  x: number;
  sum: number;
  /** the note under the pointer: its first line, and the lines after the sum */
  tip: { head: string; lines: string[] };
}
export interface Label {
  x: number;
  text: string;
  /** today, this hour or this month */
  now: boolean;
  /** has room on a phone, on a small laptop, on a wide screen */
  on: [boolean, boolean, boolean];
}
export interface Growth {
  up: boolean | null;
  value: string;
  than: string;
}
export interface Chart {
  title: string;
  total: number;
  growth: Growth | null;
  marks: Mark[];
  /** the period before, a quiet line behind */
  old: { x: number; sum: number }[];
  /** names of the two lines; null when there is only one */
  names: [string, string] | null;
  labels: Label[];
  levels: number[];
}
export type Data = Pick<HomeSummary, 'today'> & {
  day: Omit<HomeSummary['day'], 'points'>;
  month: Omit<HomeSummary['month'], 'points'>;
  year: HomeSummary['year'];
};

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
  if (to >= 2 * from)
    return { up: true, value: `${String(Math.round((10 * to) / from) / 10).replace('.', ',')} barobar` };
  const pct = Math.round((100 * (to - from)) / from);
  return { up: pct === 0 ? null : pct > 0, value: `${Math.abs(pct)}%` };
}

/** For a card, where only a short per cent has room: "14%"; null when there is nothing to say. */
export function percent(from: number, to: number): { up: boolean; value: string } | null {
  if (from <= 0) return null;
  const pct = Math.round((100 * (to - from)) / from);
  return pct === 0 ? null : { up: pct > 0, value: `${Math.min(999, Math.abs(pct))}%` };
}

const more = (up: boolean) => (up ? 'ko‘p' : 'kam');
const NONE = 'zakaz bo‘lmagan';

/** The narrowest plot of a phone, of a small laptop and of a wide screen, px. */
const WIDTHS = [260, 420, 700] as const;

/** Names under the plot: every one, every second … so that they never touch, and clear of the one that says "now". */
function labelsOf(
  names: string[],
  xs: (i: number) => number,
  now: number,
  nowText: string,
  size: number,
  nowSize = 52,
): Label[] {
  const step = names.length > 1 ? xs(1) - xs(0) : 100;
  const every = WIDTHS.map((w) => [1, 2, 3, 5, 7, 10].find((e) => (e * step * w) / 100 >= size + 8) ?? 12);
  return names.map((text, i) => ({
    x: xs(i),
    text: i === now ? nowText : text,
    now: i === now,
    on: WIDTHS.map(
      (w, k) => i % every[k]! === 0 && (Math.abs(i - now) * step * w) / 100 >= (size + nowSize) / 2 + 4,
    ) as Label['on'],
  }));
}

const levelsOf = (...lines: { sum: number }[][]) => ticks(Math.max(0, ...lines.flat().map((m) => m.sum)));

function dayChart({ total, before, hours, prev }: Data['day']): Chart {
  const first = prev[0]!.hour;
  const last = Math.max(prev.length - 1, 1);
  const x = (i: number) => (100 * i) / last;
  const now = hours.length - 1;
  const past = prev.some((h) => h.sum > 0);
  const old = past ? prev.map((h, i) => ({ x: x(i), sum: h.sum })) : [];
  const diff = total - before;
  return {
    title: 'Bugungi savdo',
    total,
    growth:
      total === 0 && before === 0
        ? null
        : diff === 0
          ? { up: null, value: 'Kechagi shu paytdagidek', than: '' }
          : { up: diff > 0, value: money(Math.abs(diff)), than: `kechagi shu paytdan ${more(diff > 0)}` },
    marks: hours.map((h, i) => ({
      x: x(i),
      sum: h.sum,
      tip: {
        head: i === now ? `${h.hour}:00 dan hozirgacha` : `${h.hour}:00 dan ${h.hour + 1}:00 gacha`,
        lines: [
          h.count ? `${number(h.count)} ta zakaz` : NONE,
          ...(past ? [`kecha ${compact(prev[i]?.sum ?? 0)}`] : []),
        ],
      },
    })),
    old,
    names: past ? ['Bugun', 'Kecha'] : null,
    labels: labelsOf(
      prev.map((_, i) => `${first + i}:00`),
      x,
      now,
      'Hozir',
      32,
    ),
    levels: levelsOf(hours, old),
  };
}

function monthChart({ total, before, days, prev }: Data['month'], today: string): Chart {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const size = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const x = (i: number) => (100 * i) / (size - 1);
  const now = days.length - 1;
  const past = prev.some((d) => d.sum > 0);
  const old = past ? prev.slice(0, size).map((d) => ({ x: x(d.day - 1), sum: d.sum })) : [];
  const c = change(before, total);
  return {
    title: 'Shu oy savdosi',
    total,
    growth: c && {
      ...c,
      than: c.up === null ? 'farq: o‘tgan oyning shu kuni bilan' : `o‘tgan oyning shu kunidan ${more(c.up)}`,
    },
    marks: days.map((d, i) => {
      const how = [d.won && `Uspeshka ${d.won}`, d.way && `Yo‘lda ${d.way}`, d.lost && `Atkaz ${d.lost}`].filter(
        Boolean,
      );
      const same = past && prev[i];
      return {
        x: x(i),
        sum: d.sum,
        tip: {
          head: `${i === now ? 'Bugun' : `${d.day}-${low(m)}`}, ${WEEKDAYS_LONG[weekday(`${today.slice(0, 8)}${String(d.day).padStart(2, '0')}`)]}`,
          lines: [how.join(', ') || NONE, ...(same ? [`o‘tgan oy ${compact(same.sum)}`] : [])],
        },
      };
    }),
    old,
    names: past ? ['Shu oy', 'O‘tgan oy'] : null,
    labels: labelsOf(
      Array.from({ length: size }, (_, i) => String(i + 1)),
      x,
      now,
      'Bugun',
      15,
    ),
    levels: levelsOf(days, old),
  };
}

function yearChart({ total, points, first, last }: Data['year']): Chart {
  const c = first && last && first.month < last.month ? change(first.sum, last.sum) : null;
  const x = (i: number) => (100 * (i + 0.5)) / 12;
  const names = MONTH_NAMES.map((n) => (n === 'Iyun' ? 'Iyn' : n === 'Iyul' ? 'Iyl' : n.slice(0, 3)));
  const now = points.length - 1;
  return {
    title: 'Shu yil savdosi',
    total,
    growth: c && {
      ...c,
      than:
        c.up === null
          ? `farq: ${low(last!.month)} va ${low(first!.month)}`
          : `${low(last!.month)} ${low(first!.month)}dan ${more(c.up)}`,
    },
    marks: points.map((p) => ({ x: x(p.month - 1), sum: p.sum, tip: { head: month(p.month), lines: [] } })),
    old: [],
    names: null,
    labels: labelsOf(names, x, now, names[now]!, 24, 36),
    levels: levelsOf(points),
  };
}

export function chartOf(period: Period, h: Data): Chart {
  if (period === 'day') return dayChart(h.day);
  return period === 'month' ? monthChart(h.month, h.today) : yearChart(h.year);
}
