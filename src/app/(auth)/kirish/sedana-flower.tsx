/**
 * The black seed flower (sedana, Nigella) of the sign-in page. Drawn on the server from a few rules, so the browser
 * gets a ready picture and no script. Colours are the `--ks-*` tokens, movement is in globals.css (".ks").
 */
const n = (v: number) => Number(v.toFixed(1));
const steps = (count: number) => Array.from({ length: count }, (_, i) => i);

const PETAL =
  'M0 -14 C-10 -40 -78 -74 -80 -130 C-81 -168 -30 -186 0 -216 C30 -186 81 -168 80 -130 C78 -74 10 -40 0 -14 Z';
const VEINS = [
  'M0 -34 C-2 -90 1 -150 0 -204',
  'M-4 -40 C-22 -84 -28 -132 -17 -184',
  'M4 -40 C22 -84 28 -132 17 -184',
  'M-8 -46 C-44 -84 -56 -122 -46 -164',
  'M8 -46 C44 -84 56 -122 46 -164',
];

function Petals({ turn, tone, delay }: { turn: number; tone: 'front' | 'back'; delay: number }) {
  return steps(5).map((i) => (
    <g key={i} transform={`rotate(${turn + i * 72})`}>
      <g className="ks-petal" style={{ animationDelay: `${delay + i * 70}ms` }}>
        <path d={PETAL} fill={`url(#ks-${tone})`} stroke="var(--ks-petal-line)" strokeWidth="1.2" />
        <path d={VEINS.join('')} fill="none" stroke="var(--ks-petal-line)" strokeWidth="1.3" strokeLinecap="round" />
      </g>
    </g>
  ));
}

/** A thread-like leaf: one rib with pairs of thin side threads, as on the real plant. */
function frond(length: number, bend: number) {
  let d = `M0 0 Q${bend} ${n(-length / 2)} 0 ${-length}`;
  for (const i of steps(5)) {
    const t = 0.24 + i * 0.15;
    const x = 2 * t * (1 - t) * bend;
    const y = -length * t;
    const reach = length * 0.34 * (1 - t * 0.55);
    for (const side of [-1, 1])
      d += `M${n(x)} ${n(y)} q${n(side * reach * 0.35)} ${n(-reach * 0.3)} ${n(side * reach * 0.62)} ${n(-reach)}`;
  }
  return d;
}

function Heart() {
  return (
    <g className="ks-heart">
      <g className="ks-stamens">
        {steps(30).map((i) => {
          const long = i % 2 === 0;
          const tip = long ? -80 : -62;
          return (
            <g key={i} transform={`rotate(${i * 12})`}>
              <path d={`M0 -18 Q${long ? 9 : -7} ${tip / 2} 0 ${tip}`} fill="none" stroke="var(--ks-stem)" strokeWidth="1.8" />
              <ellipse cy={tip - 4} rx="3.1" ry="6.2" fill="var(--ks-gold)" />
            </g>
          );
        })}
      </g>
      <circle r="27" fill="var(--ks-heart)" />
      {steps(5).map((i) => (
        <g key={i} transform={`rotate(${i * 72 + 20})`}>
          <path d="M0 -4 C-13 -10 -12 -30 0 -38 C12 -30 13 -10 0 -4 Z" fill="var(--ks-pod)" stroke="var(--ks-heart)" strokeWidth="1.5" />
          <path d="M0 -36 C2 -50 14 -54 20 -46" fill="none" stroke="var(--ks-pod)" strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}
    </g>
  );
}

export function SedanaFlower() {
  return (
    <svg viewBox="0 0 600 900" aria-hidden focusable="false" className="ks-flower">
      <defs>
        <linearGradient id="ks-front" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="var(--ks-petal-deep)" />
          <stop offset="0.55" stopColor="var(--ks-petal)" />
          <stop offset="1" stopColor="var(--ks-petal-tip)" />
        </linearGradient>
        <linearGradient id="ks-back" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="var(--ks-petal-deep)" />
          <stop offset="1" stopColor="var(--ks-petal)" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="var(--ks-stem)" strokeLinecap="round">
        <path d="M322 300 C334 480 300 660 318 900" strokeWidth="7" />
        <g strokeWidth="2.6">
          <path transform="translate(319 600) rotate(52)" d={frond(230, 30)} />
          <path transform="translate(313 690) rotate(-50)" d={frond(210, -30)} />
        </g>
      </g>
      <g transform="translate(322 296) rotate(-10) scale(1 0.93)">
        <g fill="none" stroke="var(--ks-stem)" strokeWidth="2.4" strokeLinecap="round">
          {steps(10).map((i) => (
            <path key={i} transform={`rotate(${i * 36 + 18})`} d={frond(262, i % 2 ? 14 : -14)} />
          ))}
        </g>
        <Petals turn={36} tone="back" delay={0} />
        <Petals turn={0} tone="front" delay={160} />
        <Heart />
      </g>
    </svg>
  );
}

/** Black seeds that float down slowly, each at its own place and pace. */
const SEEDS = [
  { left: '16%', size: 15, time: 19, start: -4, turn: 200 },
  { left: '34%', size: 10, time: 25, start: -17, turn: -160 },
  { left: '71%', size: 12, time: 22, start: -11, turn: 240 },
  { left: '88%', size: 16, time: 17, start: -8, turn: -220 },
];

export function Seeds() {
  return SEEDS.map((s) => (
    <span
      key={s.left}
      aria-hidden
      className="ks-seed"
      style={{
        left: s.left,
        animationDuration: `${s.time}s`,
        animationDelay: `${s.start}s`,
        ['--ks-turn' as string]: `${s.turn}deg`,
      }}
    >
      <svg viewBox="0 0 20 28" width={s.size} height={s.size * 1.4}>
        <path d="M10 1 C15 6 19 14 17 21 C15 27 6 28 3 22 C0 15 5 6 10 1 Z" fill="var(--ks-seed)" />
        <path d="M10 5 C12 11 13 17 11 23" fill="none" stroke="var(--ks-seed-shine)" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  ));
}
