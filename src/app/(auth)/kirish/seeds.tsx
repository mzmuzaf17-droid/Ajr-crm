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
        <path
          d="M10 5 C12 11 13 17 11 23"
          fill="none"
          stroke="var(--ks-seed-shine)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    </span>
  ));
}
