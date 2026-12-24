import type { Illness, Spot } from './illness';

/** Places on the drawing of a person, 200 × 400. */
const AT: Record<Spot, [x: number, y: number]> = {
  brain: [102, 20],
  head: [90, 24],
  eye: [93, 36],
  ear: [81, 39],
  nose: [100, 42],
  mouth: [100, 49],
  throat: [100, 72],
  heart: [107, 112],
  lungs: [84, 110],
  liver: [86, 142],
  stomach: [113, 146],
  belly: [100, 176],
  kidney: [83, 162],
  back: [100, 160],
  hip: [127, 208],
  bladder: [100, 201],
  low: [100, 212],
  muscle: [52, 128],
  hand: [163, 214],
  knee: [116, 292],
  kneeL: [84, 292],
  leg: [114, 336],
  foot: [116, 383],
  vessel: [147, 150],
  body: [100, 130],
};

interface Mark {
  tag: string;
  at: Spot;
  on?: boolean;
}
/** The signs of one side, from the top down, at least 30 apart and inside the drawing. */
function placed(marks: Mark[]) {
  // Places close to each other keep the order of the list, so the numbers stand 1, 2, 3.
  const row = (m: Mark) => Math.floor(AT[m.at][1] / 15);
  const list = [...marks].sort((a, b) => row(a) - row(b));
  let last = -20;
  const down = list.map((m) => ({ ...m, y: (last = Math.max(AT[m.at][1] - 6, last + 30, 16)) }));
  let next = 418;
  for (const m of down.reverse()) next = m.y = Math.min(m.y, next - 30);
  return down.reverse();
}

/** Numbers of the symptoms: a remark ("ko‘pincha belgi bo‘lmaydi") has none. */
export const numbered = (x: Illness) => {
  let n = 0;
  return x.symptoms.map((s) => ({ ...s, no: s.at ? ++n : 0 }));
};
export const LETTERS = 'ABCDEF';

/** The right half of the figure; the left one is its mirror. */
const TRUNK =
  'M99 56h9.5c0 9 1.5 13.5 8 16.5 10 4.5 20 5.5 26 13 5 7 4.5 17 2 26-3 11-10.5 12-13 18-2.5 12-7.5 20-8 33-.5 13 5.5 25 7 41 1.5 23-2.5 52-6 79-1.5 12 1.5 24 .5 40-1 21-6 38-7.5 52 0 6 8 9 9 13.5 0 2.5-1 3-3 3h-17c-1.5-7 .5-14 .5-22-.5-21-2.5-48-1.5-73-.5-27-3-55-6-79h-1Z';
const ARM =
  'M128 80c14 1 20.5 11 21.5 25 1.5 18 5 32 8 48 3.5 18 8 36 9.5 50 3.5 6 5 14 2.5 21-3 6-8.5 5.5-10.5-1-2-7-4-12-6-18-5-17-10-32-12.5-47-3-15-6.5-28-10-43Z';

/** A person: symptoms by number on the left, what it leads to by letter on the right. `on`: what the client has. */
export function BodyMap({ illness: x, on }: { illness: Illness; on: string[] }) {
  const lit = (...spots: Spot[]) => spots.some((s) => x.organs.includes(s));
  const organ = (...spots: Spot[]) =>
    lit(...spots) ? { fill: '#e0564f', stroke: '#fff', strokeWidth: 1 } : { fill: 'var(--k-dim)', opacity: 0.55 };
  const marks = (list: Mark[], left: boolean) =>
    placed(list).map((m) => {
      const [ax, ay] = AT[m.at];
      const side = left ? -20 : 220;
      const color = left ? 'var(--color-primary)' : '#b3322f';
      return (
        <g key={m.tag}>
          <path
            d={`M${side} ${m.y}H${left ? 14 : 186}L${ax} ${ay}`}
            stroke={color}
            strokeWidth={m.on ? 2.4 : 1.2}
            strokeLinejoin="round"
            opacity={m.on ? 1 : 0.6}
            fill="none"
          />
          <circle cx={ax} cy={ay} r={m.on ? 5 : 3.6} fill={color} stroke="#fff" strokeWidth="1.6" />
          {m.on && <circle cx={side} cy={m.y} r="15" fill="none" stroke={color} strokeWidth="2" />}
          <circle cx={side} cy={m.y} r="12" fill={color} />
          <text
            x={side}
            y={m.y + 4.6}
            fontSize="13"
            fontWeight="600"
            textAnchor="middle"
            fill={left ? 'var(--color-primary-fg)' : '#fff'}
          >
            {m.tag}
          </text>
        </g>
      );
    });
  const half = (
    <>
      <path d={ARM} />
      <path d={TRUNK} />
    </>
  );
  const mirror = 'matrix(-1 0 0 1 200 0)';
  return (
    <svg
      viewBox="-38 0 276 404"
      role="img"
      aria-label="Belgilar va oqibatlar tananing qayerida ekani"
      className="max-h-[348px] w-full"
    >
      <defs>
        <linearGradient id="body-light" x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity=".05" />
          <stop offset=".34" stopColor="#fff" stopOpacity=".34" />
          <stop offset=".66" stopColor="#fff" stopOpacity=".2" />
          <stop offset="1" stopColor="#000" stopOpacity=".06" />
        </linearGradient>
        <radialGradient id="body-pain">
          <stop offset="0" stopColor="#e0564f" stopOpacity=".55" />
          <stop offset="1" stopColor="#e0564f" stopOpacity="0" />
        </radialGradient>
        <clipPath id="body-shape">
          <path d={TRUNK} />
          <path d={TRUNK} transform={mirror} />
          <path d={ARM} />
          <path d={ARM} transform={mirror} />
          <path d="M100 8c14 0 21 10 20.5 24-.5 15-9.5 29-20.5 29S80 47 79.5 32C79 18 86 8 100 8Z" />
        </clipPath>
      </defs>
      <ellipse cx="100" cy="395" rx="56" ry="6" fill="var(--k-dim)" opacity=".28" />
      <g fill="var(--k-avatar)" stroke="var(--k-dim)" strokeWidth="1">
        <ellipse cx="79.5" cy="37" rx="3.6" ry="6.5" />
        <ellipse cx="120.5" cy="37" rx="3.6" ry="6.5" />
        {half}
        <g transform={mirror}>{half}</g>
        <path d="M100 8c14 0 21 10 20.5 24-.5 15-9.5 29-20.5 29S80 47 79.5 32C79 18 86 8 100 8Z" />
      </g>
      <rect width="200" height="404" fill="url(#body-light)" clipPath="url(#body-shape)" />
      {/* Collar bones, chest, navel, knees: only a hint. */}
      <g fill="none" stroke="var(--k-dim)" strokeWidth="1.3" strokeLinecap="round" opacity=".75">
        <path d="M70 84c10 1 18 2 26 5M130 84c-10 1-18 2-26 5" />
        <path d="M94 43.500c4 2.5 8 2.5 12 0" />
        <path d="M100 236c0 20-1 34-2 48M76 300c4 4 10 4 15 1M124 300c-4 4-10 4-15 1" />
      </g>
      {/* Spine */}
      <g {...organ('back')}>
        {[78, 86, 94, 102, 110, 118, 126, 134, 142, 150, 158, 166, 174, 182].map((y) => (
          <rect key={y} x="96.5" y={y} width="7" height="5.6" rx="2" stroke="none" />
        ))}
      </g>
      {/* Lungs, liver, stomach, bowel, kidneys, bladder */}
      <path
        d="M94 88c-11 0-20 15-20.5 34 0 8 14 7 20.5 1 2-10 2-24 0-35ZM106 88c11 0 20 15 20.5 34 0 8-14 7-20.5 1-2-10-2-24 0-35Z"
        {...organ('lungs')}
      />
      <path d="M94 94v24M88 104l6 5M106 94v24M112 104l-6 5" stroke="#fff" strokeOpacity=".55" fill="none" />
      <path
        d="M85 168c-8-3-9-17 0-17 5 1 4 5 2 8 2 4 2 8-2 9ZM115 168c8-3 9-17 0-17-5 1-4 5-2 8-2 4-2 8 2 9Z"
        {...organ('kidney')}
      />
      <path d="M77 131c10-4 25-3 31 1-2 7-9 9-15 13-7 5-16 4-17-3Z" {...organ('liver')} />
      <path d="M107 129c1 7 7 4 13 6 8 3 7 19-5 21-7 1-11-2-14 0 3-5 4-14 6-27Z" {...organ('stomach')} />
      <path
        d="M81 194v-19c0-4 3-5 6-5h26c4 0 6 2 6 6v18M90 178c3-3 7 3 10 0s7 3 10 0M90 186c3-3 7 3 10 0s7 3 10 0"
        fill="none"
        stroke={lit('belly') ? '#e0564f' : 'var(--k-dim)'}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={lit('belly') ? 1 : 0.55}
      />
      <ellipse cx="100" cy="201" rx="7.5" ry="5.5" {...organ('bladder')} />
      {/* Heart */}
      <path
        d="M107 124c-10-6-13-12-10-17 3-4 8-3 10 1 2-4 8-5 11-1 3 6-1 12-11 17Z"
        fill={lit('heart') ? '#e0564f' : 'var(--k-dim)'}
        stroke="#fff"
        strokeWidth="1.2"
      />
      {/* Brain, eyes, nose, thyroid */}
      <path
        d="M100 13c-3-2-7-1-8 1-4 0-6 3-5 6-2 3-1 7 3 8 2 3 7 3 10 1 3 2 8 2 10-1 4-1 5-5 3-8 1-3-1-6-5-6-1-2-5-3-8-1ZM100 13v16"
        {...organ('brain')}
        stroke="#fff"
        strokeWidth="1"
      />
      <ellipse cx="93" cy="36" rx="2.6" ry="1.8" fill={lit('eye') ? '#e0564f' : 'var(--k-strong)'} opacity=".9" />
      <ellipse cx="107" cy="36" rx="2.6" ry="1.8" fill={lit('eye') ? '#e0564f' : 'var(--k-strong)'} opacity=".9" />
      <path d="M100 37l-2 6h4Z" fill={lit('nose') ? '#e0564f' : 'var(--k-dim)'} />
      <path
        d="M99 69c-3-5-9-4-8 2 1 5 6 7 8 2h2c2 5 7 3 8-2 1-6-5-7-8-2Z"
        fill={lit('throat') ? '#e0564f' : 'var(--k-dim)'}
        opacity={lit('throat') ? 1 : 0.55}
      />
      {/* Knees, and a glow where there is no organ of its own */}
      <circle cx="84" cy="292" r="7" {...organ('knee', 'kneeL')} />
      <circle cx="116" cy="292" r="7" {...organ('knee', 'kneeL')} />
      {(['low', 'hip', 'leg', 'foot', 'hand', 'knee', 'throat', 'nose', 'heart', 'back'] as Spot[])
        .filter((s) => lit(s))
        .map((s) => (
          <circle key={s} cx={AT[s][0]} cy={AT[s][1]} r={s === 'leg' ? 26 : 19} fill="url(#body-pain)" />
        ))}
      {(lit('vessel') || lit('leg')) && (
        <path
          d={lit('leg') ? 'M116 300c5 12-4 20 1 32s-5 22-1 40' : 'M133 92c8 22 12 44 18 66s10 36 11 50'}
          fill="none"
          stroke={lit('leg') ? '#5b78c9' : '#e0564f'}
          strokeWidth="3"
          strokeLinecap="round"
        />
      )}
      {marks(
        numbered(x)
          .filter((s) => s.no)
          .map((s) => ({ tag: String(s.no), at: s.at!, on: on.includes(s.text) })),
        true,
      )}
      {marks(
        x.consequences.map((c, i) => ({ tag: LETTERS[i]!, at: c.at })),
        false,
      )}
    </svg>
  );
}
