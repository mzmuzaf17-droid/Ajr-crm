/**
 * The AJR logo: the letters themselves are the sign, with a black seed (sedana) as the dot of the J.
 * `LogoMark` is the J alone on gold, for small places; src/app/icon.svg is the same drawing for the browser tab.
 */
const GOLD = '#e9b949';
const INK = '#1b1916';
const SEED = 'M0 -9C3.6 -5.6 6 -.8 4.9 3.8C3.8 7.8 -2.6 8.6 -4.8 4.6C-6.8 0 -3.4 -5.6 0 -9Z';
const CREASE = 'M.2 -5.4C1.5 -1.8 1.9 1.6 .7 4.6';
const LETTERS = [
  // A: thick stroke, thin stroke, the bar drawn as one sweep
  'M23.5 14L33.5 11.5L49 50H37.5Z',
  'M27.4 15.4L29.6 21L14.6 50H8.6Z',
  'M3 45C14 36.5 28 34.6 41.5 37.6L42.6 41C29 39 16 40 3 45Z',
  // J
  'M57 21L67.5 18V45C67.5 58 60 66 49 66C40.6 66 35.4 61 35 54.6C38.6 58.6 43 59.8 47.2 58.8C54.4 57 57 52.4 57 45Z',
  // R: stem, bowl, leg
  'M78 14.6L88.5 12.3V50H78Z',
  'M87.6 12.5C105 9 115 14 115 23.6C115 32 108.4 36.6 98 37.6L88 38V33.6C99 33.4 104 30 104 24C104 17.6 99 15.4 88 16.8Z',
  'M93.6 36.6L105 35C110 43.4 116 48.6 125 49C128.6 49.2 131.4 48 133 46.4C131.4 53.4 126 56.6 119.4 55.6C108.6 54 100.6 46.6 93.6 36.6Z',
].join('');

function Seed({ at, fill, crease }: { at: string; fill: string; crease: string }) {
  return (
    <g transform={at}>
      <path d={SEED} fill={fill} />
      <path d={CREASE} fill="none" stroke={crease} strokeWidth="1.3" strokeLinecap="round" />
    </g>
  );
}

/** The whole word, in gold on the seed-black stage of the sign-in page. */
export function LogoWord() {
  return (
    <svg viewBox="0 0 136 68" role="img" aria-label="AJR">
      <path d={LETTERS} fill={GOLD} />
      <Seed at="translate(63.4 8.4) rotate(24) scale(.92)" fill={GOLD} crease={INK} />
    </svg>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden className={className}>
      <rect width="64" height="64" rx="18" fill={GOLD} />
      <path
        d="M31 26L41.5 23V42C41.5 52.6 34.6 59 25.6 59C17.6 59 12.4 54 12 47C15.2 51 19.6 52.6 23.8 51.6C28.8 50.4 31 47 31 41Z"
        fill={INK}
      />
      <Seed at="translate(37.4 12.6) rotate(24) scale(.98)" fill={INK} crease={GOLD} />
    </svg>
  );
}
