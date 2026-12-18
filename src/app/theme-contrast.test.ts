import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Theme tokens live in globals.css (`:root` = light, `.dark` = dark).
 * This test reads them as text and checks WCAG 2.x contrast for the pairs the UI really uses.
 */
const css = readFileSync(path.resolve(import.meta.dirname, 'globals.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const re = new RegExp(`(^|\\n)${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`);
  const m = re.exec(css);
  if (!m) throw new Error(`No ${selector} block in globals.css`);
  const out: Record<string, string> = {};
  for (const d of m[2]!.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[d[1]!] = d[2]!.trim();
  return out;
}

type Rgb = [number, number, number];

function hex(v: string): Rgb {
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (!m) throw new Error(`Expected a #rrggbb colour, got "${v}"`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance([r, g, b]: Rgb) {
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** `fg` painted at `alpha` over `bg` — how Tailwind's `bg-danger/15` lands on a card. */
function over(fg: Rgb, alpha: number, bg: Rgb): Rgb {
  return fg.map((c, i) => Math.round(c * alpha + bg[i]! * (1 - alpha))) as Rgb;
}

const root = block(':root');
const themes = { light: root, dark: { ...root, ...block('.dark') } } as const;

const AA = 4.5;
const pairs: [fg: string, bg: string, min: number][] = [
  ['--foreground', '--background', AA],
  ['--foreground', '--card', AA],
  ['--foreground', '--muted', AA],
  ['--foreground', '--own-note', AA],
  ['--muted-foreground', '--card', AA],
  ['--muted-foreground', '--background', AA],
  ['--muted-foreground', '--muted', AA],
  ['--primary-foreground', '--primary', AA],
  ['--primary-foreground', '--primary-hover', AA],
  ['--primary', '--card', AA],
  ['--primary-strong', '--primary-soft', AA],
  ['--destructive', '--card', AA],
  ['--success', '--card', AA],
  ['--warning', '--card', AA],
  ['--danger-fg', '--danger-bg', AA],
  ['--danger-solid-fg', '--danger-solid', AA],
  ['--warning-fg', '--warning-bg', AA],
  ['--success-fg', '--success-bg', AA],
  ['--success-solid-fg', '--success-solid', AA],
  ['--sidebar-foreground', '--sidebar', 3],
  // Kanban board scroll bar (a control): thumb on its track and on the page, and the hover thumb.
  ['--board-scroll-thumb', '--board-scroll-track', 3],
  ['--board-scroll-thumb', '--background', 3],
  ['--primary', '--board-scroll-track', 3],
];
const stages = Object.keys(root)
  .filter((k) => /^--st-[a-z]+-fg$/.test(k))
  .map((k) => k.replace(/-fg$/, ''));

describe.each(Object.entries(themes))('%s theme contrast', (_name, t) => {
  const c = (k: string) => {
    const v = t[k];
    if (!v) throw new Error(`Token ${k} is missing`);
    return hex(v);
  };

  it.each(pairs)('%s on %s ≥ %s:1', (fg, bg, min) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(min);
  });

  it('has all eight stage colours', () => {
    expect(stages).toHaveLength(8);
  });

  it.each(stages)('%s-fg on %s-bg ≥ 4.5:1', (st) => {
    expect(contrast(c(`${st}-fg`), c(`${st}-bg`))).toBeGreaterThanOrEqual(AA);
  });

  // Due-time chips on the dashboard and kanban: `bg-danger/15 text-danger` and `bg-warning/15 text-warning` on a card.
  it.each(['--destructive', '--warning', '--success'])('%s text on its own 15 percent tint over a card ≥ 4.5:1', (k) => {
    expect(contrast(c(k), over(c(k), 0.15, c('--card')))).toBeGreaterThanOrEqual(AA);
  });
});

// The dashboard plan card (.ajr-hero) is navy in both themes and re-points the base tokens to these.
describe('plan card (.ajr-hero) contrast', () => {
  const c = (k: string) => hex(root[k] ?? '');
  const text = ['--hero-foreground', '--hero-muted', '--hero-primary', '--hero-success', '--hero-warning'];
  const cases = ['--hero-from', '--hero-to'].flatMap((bg) => text.map((fg) => [fg, bg] as const));
  cases.push(['--hero-foreground', '--hero-tile'], ['--hero-muted', '--hero-tile']);

  it.each(cases)('%s on %s ≥ 4.5:1', (fg, bg) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(AA);
  });

  it('re-points the base tokens', () => {
    const hero = block('.ajr-hero');
    expect(hero['--foreground']).toBe('var(--hero-foreground)');
    expect(hero['--muted-foreground']).toBe('var(--hero-muted)');
    expect(hero['--muted']).toBe('var(--hero-tile)');
  });
});

// Dashboard (U19): the light look stays as reviewed; in the dark theme it has its own dark tokens instead of a
// white panel. Chart colours are tokens too, so lines, dots and the donut follow the theme.
describe.each([
  ['light', '.ajr-report-dashboard'],
  ['dark', '.dark .ajr-report-dashboard'],
] as const)('dashboard (%s) contrast', (name, selector) => {
  const t = { ...(name === 'dark' ? themes.dark : root), ...block('.ajr-report-dashboard'), ...block(selector) };
  const c = (k: string) => {
    const v = t[k];
    if (!v) throw new Error(`Token ${k} is missing`);
    return hex(v);
  };
  const text: [string, string][] = [
    ['--foreground', '--background'],
    ['--foreground', '--card'],
    ['--muted-foreground', '--card'],
    ['--muted-foreground', '--muted'],
    ['--primary-foreground', '--primary'],
    ['--primary', '--card'],
    ['--primary-strong', '--primary-soft'],
    ['--danger-fg', '--danger-bg'],
  ];
  it.each(text)('%s on %s ≥ 4.5:1', (fg, bg) => {
    expect(contrast(c(fg), c(bg))).toBeGreaterThanOrEqual(AA);
  });
  // Lines and the donut are graphics: WCAG 1.4.11 asks 3:1 against the card.
  it.each(['--dash-placed', '--dash-kept', '--dash-ordered'])('%s on the card ≥ 3:1', (k) => {
    expect(contrast(c(k), c('--card'))).toBeGreaterThanOrEqual(3);
  });
  it('declares its colour scheme', () => {
    const body = css.slice(css.indexOf(`\n${selector} {`)).split('}')[0]!;
    expect(/color-scheme:\s*(\w+)/.exec(body)?.[1]).toBe(name);
  });
});
