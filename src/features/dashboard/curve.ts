/** Soft lines of the home screen (U39): the wave of "Savdo" and the small lines on the cards. */
export type Point = readonly [x: number, y: number];

const p2 = (n: number) => String(Math.round(n * 100) / 100);

/** A smooth SVG path through every point. It never rises above or falls below the days it joins (monotone cubic). */
export function curve(p: readonly Point[]): string {
  if (p.length < 2) return '';
  const slope = p.slice(1).map(([x, y], i) => (y - p[i]![1]) / (x - p[i]![0]));
  const at = p.map((_, i) => {
    const a = slope[i - 1];
    const b = slope[i];
    if (a === undefined || b === undefined) return (a ?? b)!;
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  let d = `M${p2(p[0]![0])},${p2(p[0]![1])}`;
  for (let i = 0; i < p.length - 1; i++) {
    const [x1, y1] = p[i]!;
    const [x2, y2] = p[i + 1]!;
    const k = (x2 - x1) / 3;
    d += ` C${p2(x1 + k)},${p2(y1 + at[i]! * k)} ${p2(x2 - k)},${p2(y2 - at[i + 1]! * k)} ${p2(x2)},${p2(y2)}`;
  }
  return d;
}

/** The days of the month as a few calm points: the middle of every few days, a little smoothed. */
export function sparkValues(days: readonly number[]): number[] {
  const step = Math.max(1, Math.ceil(days.length / 8));
  const mean: number[] = [];
  for (let i = 0; i < days.length; i += step) {
    const part = days.slice(i, i + step);
    mean.push(part.reduce((a, b) => a + b, 0) / part.length);
  }
  if (mean.length === 1) mean.push(mean[0]!);
  return mean.map((v, i) => Math.round((0.7 * v + 0.15 * (mean[i - 1] ?? v) + 0.15 * (mean[i + 1] ?? v)) * 1e6) / 1e6);
}
