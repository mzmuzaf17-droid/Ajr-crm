import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FACES } from '@/lib/format';
import { THEMES } from '@/lib/themes';

/**
 * Theme tokens live in globals.css: day (`:root, .light`) and night (`.dark`).
 * This test reads them as text and checks WCAG 2.x contrast for the pairs the UI really uses.
 */
const css = readFileSync(path.resolve(import.meta.dirname, 'globals.css'), 'utf8');

function block(selector: string): Record<string, string> {
  const re = new RegExp(`(^|\\n)${selector.replaceAll('.', '\\.')}\\s*\\{([^}]*)\\}`);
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

const root = block(':root,\n.light');
const themes = { light: root, dark: { ...root, ...block('.dark') } } as const;

const AA = 4.5;
const pairs: [fg: string, bg: string, min: number][] = [
  ['--foreground', '--background', AA],
  ['--foreground', '--card', AA],
  ['--foreground', '--muted', AA],
  ['--foreground', '--own-note', AA],
  // The card (U31): names by role, times on an own note, the phone button, passed stages, task chips.
  ['--own-name', '--own-note', AA],
  ['--muted-foreground', '--own-note', AA],
  ['--role-rop', '--card', AA],
  ['--role-admin', '--card', AA],
  ['--call-foreground', '--call', AA],
  ['--call-foreground', '--call-hover', AA],
  ['--foreground', '--primary-soft', AA],
  ['--muted-foreground', '--primary-soft', AA],
  ['--danger-fg', '--danger-bg', AA],
  ['--muted-foreground', '--card', AA],
  ['--muted-foreground', '--background', AA],
  ['--muted-foreground', '--muted', AA],
  ['--primary-foreground', '--primary', AA],
  ['--primary-foreground', '--primary-hover', AA],
  // Links and coloured words use --link; --primary is only a filled surface, so a dark theme can keep a deep blue.
  ['--link', '--card', AA],
  ['--link', '--background', AA],
  ['--link', '--muted', AA],
  ['--link', '--primary-soft', AA],
  ['--primary-strong', '--primary-soft', AA],
  ['--primary-strong', '--card', AA],
  // The one main action of a screen ("+ Yangi lid", "Buyurtma urish"): both ends of its gradient.
  ['--action-foreground', '--action', AA],
  ['--action-foreground', '--action-end', AA],
  ['--action-foreground', '--action-hover', AA],
  ['--destructive', '--card', AA],
  ['--success', '--card', AA],
  ['--warning', '--card', AA],
  ['--danger-fg', '--danger-bg', AA],
  ['--danger-solid-fg', '--danger-solid', AA],
  ['--warning-fg', '--warning-bg', AA],
  ['--success-fg', '--success-bg', AA],
  ['--success-solid-fg', '--success-solid', AA],
  ['--sidebar-foreground', '--sidebar', AA],
  // Kanban board scroll bar (a control): thumb on its track and on the page, and the hover thumb.
  ['--board-scroll-thumb', '--board-scroll-track', 3],
  ['--board-scroll-thumb', '--background', 3],
  ['--link', '--board-scroll-track', 3],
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

  it('has the colours of the eight stages and of "Uspeshka"', () => {
    expect(stages).toHaveLength(9);
  });

  it.each(stages)('%s-fg on %s-bg ≥ 4.5:1', (st) => {
    expect(contrast(c(`${st}-fg`), c(`${st}-bg`))).toBeGreaterThanOrEqual(AA);
  });

  // Due-time chips on the dashboard and kanban: `bg-danger/15 text-danger` and `bg-warning/15 text-warning` on a card.
  it.each(['--destructive', '--warning', '--success'])(
    '%s text on its own 15 percent tint over a card ≥ 4.5:1',
    (k) => {
      expect(contrast(c(k), over(c(k), 0.15, c('--card')))).toBeGreaterThanOrEqual(AA);
    },
  );
});

/** The page is a soft gradient: text must read on its strongest spot too, straight on it and on a board column. */
describe.each(Object.entries(themes))('text over the page gradient (%s)', (_name, t) => {
  const rgba = (v: string) => {
    const m = /rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)/.exec(v);
    if (!m) throw new Error(`Expected rgb(r g b / a), got "${v}"`);
    return { colour: [Number(m[1]), Number(m[2]), Number(m[3])] as Rgb, alpha: Number(m[4]) };
  };
  const glows = [...(t['--page'] ?? '').matchAll(/radial-gradient\([^,]+,\s*(rgb\([^)]+\))/g)].map((m) => rgba(m[1]!));
  const spots = glows.map((g) => over(g.colour, g.alpha, hex(t['--background'] ?? '')));
  const lane = rgba(t['--lane'] ?? '');

  it('has at least one glow', () => expect(spots.length).toBeGreaterThan(0));

  it.each(['--foreground', '--muted-foreground', '--link', '--destructive'])('%s ≥ 4.5:1', (k) => {
    for (const spot of spots) {
      expect(contrast(hex(t[k] ?? ''), spot), 'on the page').toBeGreaterThanOrEqual(AA);
      expect(contrast(hex(t[k] ?? ''), over(lane.colour, lane.alpha, spot)), 'on a column').toBeGreaterThanOrEqual(AA);
    }
  });
});

/** The customer card (U31) has its own surfaces, some of them see-through: each is laid over what is really under it. */
const ownCard = { light: {}, dark: block('.dark .kc,\n.dark.kc') };
describe.each(Object.entries(themes))('customer card (%s)', (name, t) => {
  const card: Record<string, string> = { ...t, ...block('.kc'), ...ownCard[name as keyof typeof ownCard] };
  const lay = (k: string, under: Rgb): Rgb => {
    const v = card[k];
    if (!v) throw new Error(`Token ${k} is missing`);
    const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(v);
    return m ? over([Number(m[1]), Number(m[2]), Number(m[3])], Number(m[4]), under) : hex(v);
  };
  const page = hex(card['--background']!);
  /** the accent at n% over the card's base: hovered rows, chosen answers */
  const tint = (n: number) => over(lay('--link', page), (n / 100) * Number(card['--k-f']), lay('--k-base', page));
  const side = lay('--k-side', page);
  const sheet = lay('--k-sheet', side);
  const at = {
    panel: lay('--k-panel', page),
    side,
    sheet,
    own: lay('--own-note', sheet),
    task: lay('--k-task', side),
    late: lay('--k-late', side),
    passed: lay('--k-passed', page),
    now: lay('--primary', page),
    window: lay('--k-pop', page),
    row: tint(10),
    chosen: tint(13),
    face: tint(18),
    mention: lay('--k-me', sheet),
    composer: lay('--card', page),
  };
  const words: [string, keyof typeof at][] = [
    ...(['panel', 'side', 'sheet', 'own', 'task', 'passed', 'window', 'row', 'chosen'] as const).flatMap(
      (on): [string, keyof typeof at][] => [
        ['--foreground', on],
        ['--muted-foreground', on],
      ],
    ),
    ['--k-strong', 'sheet'],
    ['--k-strong', 'task'],
    ['--own-name', 'own'],
    ['--role-rop', 'sheet'],
    ['--role-admin', 'sheet'],
    ['--k-courier', 'sheet'],
    ['--k-logistics', 'sheet'],
    ['--link', 'panel'],
    ['--link', 'window'],
    ['--link', 'row'],
    ['--link', 'face'],
    ['--link', 'mention'],
    ['--k-late-fg', 'late'],
    ['--k-late-fg', 'window'],
    ['--k-now', 'now'],
    ['--k-hint', 'composer'],
  ];
  it.each(words)('%s on the %s ≥ 4.5:1', (k, on) => {
    expect(contrast(lay(k, at[on]), at[on])).toBeGreaterThanOrEqual(AA);
  });
  // Signs, not words: 3:1.
  it.each([
    ['--k-warn', 'panel'],
    ['--link', 'passed'],
    ['--k-late-fg', 'late'],
  ] as [string, keyof typeof at][])('%s sign on the %s ≥ 3:1', (k, on) => {
    expect(contrast(lay(k, at[on]), at[on])).toBeGreaterThanOrEqual(3);
  });
});

/** Side panel, board and "Xabarlar" (U33): their own surfaces; the see-through ones are laid over the page. */
const ownNav = { light: {}, dark: block('.dark .nv,\n.dark.nv') };
describe.each(Object.entries(themes))('panel and board (%s)', (name, t) => {
  const nav: Record<string, string> = { ...t, ...block('.nv'), ...ownNav[name as keyof typeof ownNav] };
  const lay = (k: string, under: Rgb): Rgb => {
    const v = nav[k];
    if (!v) throw new Error(`Token ${k} is missing`);
    const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(v);
    return m ? over([Number(m[1]), Number(m[2]), Number(m[3])], Number(m[4]), under) : hex(v);
  };
  const page = hex(nav['--background']!);
  // The panel is a soft slope: both of its ends must carry the words.
  const ends = [...nav['--n-side']!.matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)|#[0-9a-f]{6}/g)].map((m) =>
    m[1] ? over([Number(m[1]), Number(m[2]), Number(m[3])], Number(m[4]), page) : hex(m[0]),
  );
  it('the panel has two ends', () => expect(ends).toHaveLength(2));
  it.each(['--n-item', '--muted-foreground', '--foreground', '--destructive'])('%s on the panel ≥ 4.5:1', (k) => {
    for (const end of ends) {
      expect(contrast(hex(nav[k]!), end)).toBeGreaterThanOrEqual(AA);
      const [r, g, b, a] = [...nav['--n-hover']!.matchAll(/[\d.]+/g)].map(Number) as [number, number, number, number];
      expect(contrast(hex(nav[k]!), over([r, g, b], a, end)), 'under the mouse').toBeGreaterThanOrEqual(AA);
    }
  });
  it.each([
    ['--primary-strong', '--n-on'],
    ['--foreground', '--n-on'],
    ['--muted-foreground', '--n-on'],
    ['--primary-strong', '--n-chip'],
    ['--primary-strong', '--primary-soft'],
    ['--n-late-fg', '--n-late'],
    ['--link', '--n-avatar'],
    // The menu under my name opens from the panel and has its words (U41: they were white on white).
    ['--foreground', '--n-pop'],
    ['--muted-foreground', '--n-pop'],
    ['--destructive', '--n-pop'],
  ])('%s on %s inside the panel ≥ 4.5:1', (k, on) => {
    expect(contrast(hex(nav[k]!), hex(nav[on]!))).toBeGreaterThanOrEqual(AA);
  });
  const at = {
    on: lay('--n-on', page),
    chip: lay('--n-chip', page),
    late: lay('--n-late', page),
    face: lay('--n-face', page),
    avatar: lay('--n-avatar', page),
    strip: lay('--n-strip', page),
    field: lay('--muted', lay('--n-strip', page)),
    card: lay('--n-card', page),
    hovered: lay('--muted', lay('--n-card', page)),
    lateCard: lay('--muted', lay('--n-late-card', page)),
    pop: lay('--n-pop', page),
    soft: lay('--primary-soft', page),
  };
  it.each([
    ['--primary-strong', 'on'],
    ['--muted-foreground', 'on'],
    ['--foreground', 'on'],
    ['--primary-strong', 'chip'],
    ['--n-late-fg', 'late'],
    ['--link', 'face'],
    ['--link', 'avatar'],
    ['--foreground', 'strip'],
    ['--link', 'strip'],
    ['--muted-foreground', 'field'],
    ['--foreground', 'field'],
    ['--foreground', 'card'],
    ['--muted-foreground', 'card'],
    ['--destructive', 'card'],
    ['--muted-foreground', 'hovered'],
    ['--foreground', 'lateCard'],
    ['--muted-foreground', 'lateCard'],
    ['--foreground', 'pop'],
    ['--muted-foreground', 'pop'],
    ['--link', 'pop'],
    ['--destructive', 'pop'],
    ['--primary-strong', 'soft'],
  ] as [string, keyof typeof at][])('%s on the %s ≥ 4.5:1', (k, on) => {
    expect(contrast(hex(nav[k]!), at[on])).toBeGreaterThanOrEqual(AA);
  });
  // The five cards of the home screen (U40): words on the strongest colour of each card, the sign on its chip.
  it.each(['lead', 'near', 'order', 'ok'])('home card "%s" ≥ 4.5:1', (k) => {
    for (const end of [nav['--kpi-base']!, nav[`--kpi-${k}`]!])
      for (const word of ['--foreground', '--muted-foreground', '--success-fg'])
        expect(contrast(hex(nav[word]!), hex(end)), `${word} on ${end}`).toBeGreaterThanOrEqual(AA);
    expect(contrast(hex(nav[`--kpi-${k}-ic`]!), hex(nav[`--kpi-${k}-chip`]!))).toBeGreaterThanOrEqual(AA);
  });
  it.each(['a', 'b', 'c'])('the first home card, colour %s ≥ 4.5:1', (k) => {
    for (const word of ['#ffffff', nav['--kpi-main-sub']!])
      expect(contrast(hex(word), hex(nav[`--kpi-main-${k}`]!)), word).toBeGreaterThanOrEqual(AA);
  });
  it('the note of the home chart ≥ 4.5:1', () => {
    expect(contrast(hex(nav['--tip-sub']!), hex(nav['--foreground']!))).toBeGreaterThanOrEqual(AA);
    expect(contrast(lay('--n-strip', page), hex(nav['--foreground']!))).toBeGreaterThanOrEqual(AA);
  });
  it('initials on every avatar tint ≥ 4.5:1', () => {
    const mix = (k: string, to: Rgb, hue: string) => over(hex(hue), parseInt(nav[k]!, 10) / 100, to);
    for (const hue of FACES)
      expect(
        contrast(mix('--face-ink', hex(nav['--foreground']!), hue), mix('--face-mix', hex(nav['--face-base']!), hue)),
        hue,
      ).toBeGreaterThanOrEqual(AA);
  });
});

// Dashboard charts are graphics: WCAG 1.4.11 asks 3:1 against the card. The soft bars of the other months
// are the approved quiet colour; their sums are in the note under the pointer and in the hidden table.
describe.each(Object.entries(themes))('dashboard charts (%s)', (_name, t) => {
  it.each(['--chart-main'])('%s on the card ≥ 3:1', (k) => {
    expect(contrast(hex(t[k] ?? ''), hex(t['--card'] ?? ''))).toBeGreaterThanOrEqual(3);
  });
});

describe('themes', () => {
  it.each([
    [':root,\n.light', 'light'],
    ['.dark', 'dark'],
  ])('%s declares its colour scheme', (selector, scheme) => {
    const body = css.slice(css.indexOf(`\n${selector} {`)).split('}')[0]!;
    expect(/color-scheme:\s*(\w+)/.exec(body)?.[1]).toBe(scheme);
  });

  it('every theme in the menu has its own block', () => {
    expect(THEMES.map((t) => t.id)).toEqual(['light', 'dark']);
    expect(THEMES.map((t) => t.name)).toEqual(['Kunduzgi', 'Tungi']);
    for (const t of THEMES) expect(css).toMatch(new RegExp(`\\n\\.${t.id} \\{`));
  });
});

/** The sign-in page (U38): the words over the dark stage, on both ends of its gradient. */
describe('sign-in stage contrast', () => {
  const base = block('.ks');
  it.each(
    Object.entries({ light: base, dark: { ...base, ...block('.dark .ks') } }),
  )('%s', (_name, t) => {
    for (const bg of ['--ks-stage', '--ks-stage-light'])
      expect(contrast(hex(t['--ks-fg'] ?? ''), hex(t[bg] ?? ''))).toBeGreaterThanOrEqual(AA);
  });
});
