import type { Illness, Picture, Spot } from './illness';

/** Drawings of the illness pages (U36): schemes, not anatomy. Their colours are those of the body, the same in every theme. */

const RED = '#d9534f';
const PALE = '#f3b7b3';
const WALL = '#c98b88';

const Cell = ({ x, y, r = 9, c = RED }: { x: number; y: number; r?: number; c?: string }) => (
  <>
    <ellipse cx={x} cy={y} rx={r} ry={r * 0.78} fill={c} />
    <ellipse cx={x} cy={y} rx={r * 0.45} ry={r * 0.3} fill="#fff" opacity=".35" />
  </>
);
type Dots = [number, number][];
const cells = (list: Dots, r?: number, c?: string) =>
  list.map(([x, y]) => <Cell key={`${x}/${y}`} x={x} y={y} r={r} c={c} />);
const Tube = ({ top, bottom }: { top: number; bottom: number }) => (
  <>
    <rect x="0" y={top - 12} width="240" height={bottom - top + 24} fill={WALL} />
    <rect x="0" y={top} width="240" height={bottom - top} fill="#fde9e7" />
  </>
);
const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

function Vessel({ ill }: { ill: boolean }) {
  return ill ? (
    <>
      <Tube top={32} bottom={68} />
      {cells([
        [24, 50],
        [62, 42],
        [98, 56],
        [134, 43],
        [172, 55],
        [212, 47],
      ])}
      {[45, 120, 195].map((x) => (
        <path
          key={x}
          d={`M${x} 36V6m-7 8 7-8 7 8M${x} 64v30m-7-8 7 8 7-8`}
          stroke="#a42626"
          strokeWidth="4"
          {...round}
        />
      ))}
    </>
  ) : (
    <>
      <Tube top={18} bottom={82} />
      {cells([
        [24, 38],
        [70, 60],
        [118, 36],
        [160, 64],
        [208, 42],
      ])}
      <path d="M88 50h58m-9-8 9 8-9 8" stroke="#a96f6c" strokeWidth="3.5" {...round} />
    </>
  );
}

const SUGAR: { ok: Dots; ill: Dots } = {
  ok: [
    [62, 48],
    [122, 58],
    [182, 42],
  ],
  ill: [
    [14, 64],
    [52, 30],
    [56, 58],
    [74, 42],
    [112, 34],
    [118, 56],
    [134, 70],
    [168, 58],
    [176, 34],
    [190, 72],
    [196, 44],
    [226, 36],
    [36, 72],
    [84, 28],
  ],
};
const Sugar = ({ ill }: { ill: boolean }) => (
  <>
    <Tube top={18} bottom={82} />
    {cells([
      [30, 40],
      [92, 64],
      [150, 36],
      [210, 62],
    ])}
    {SUGAR[ill ? 'ill' : 'ok'].map(([x, y]) => (
      <rect
        key={`${x}/${y}`}
        x={x - 6}
        y={y - 6}
        width="12"
        height="12"
        rx="2.5"
        fill="#fff"
        stroke="#c98a12"
        strokeWidth="2.4"
        transform={`rotate(${((x * 7) % 40) - 20} ${x} ${y})`}
      />
    ))}
  </>
);

const Cells = ({ ill }: { ill: boolean }) => (
  <>
    <Tube top={18} bottom={82} />
    {ill
      ? cells(
          [
            [30, 42],
            [88, 62],
            [146, 38],
            [204, 60],
          ],
          9,
          PALE,
        )
      : cells(
          [
            [16, 36],
            [44, 62],
            [70, 34],
            [92, 58],
            [118, 38],
            [142, 66],
            [164, 40],
            [190, 62],
            [214, 36],
            [228, 66],
            [118, 70],
            [66, 72],
          ],
          10,
        )}
  </>
);

const Sleep = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#eef2fb" />
    <rect x="16" y="34" width="208" height="28" rx="8" fill="#d7dff0" />
    {(ill
      ? [
          [62, 30],
          [104, 24],
          [140, 38],
          [190, 18],
        ]
      : [[24, 192]]
    ).map(([x, w]) => (
      <rect key={x} x={x} y="34" width={w} height="28" rx="7" fill="#2f5bd3" />
    ))}
    {ill && [97, 134, 184].map((x) => <circle key={x} cx={x} cy="22" r="4" fill="#d08a12" />)}
    {['23:00', '03:00', '07:00'].map((t, i) => (
      <text key={t} x={[34, 120, 206][i]} y="84" fontSize="13" textAnchor="middle" fill="#4c5a74">
        {t}
      </text>
    ))}
  </>
);

const BONE = { fill: '#f4ead7', stroke: '#cdb68d', strokeWidth: 2 };
const Joint = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path d={`M78 0h84v14c0 24-14 ${ill ? 32 : 26}-42 ${ill ? 32 : 26}S78 38 78 14Z`} {...BONE} />
    <path
      d={`M72 100V80c0-10 16-${ill ? 20 : 14} 48-${ill ? 20 : 14}s48 ${ill ? 10 : 4} 48 ${ill ? 20 : 14}v20Z`}
      {...BONE}
    />
    {ill ? (
      <>
        <path d="M84 30c5 7 12 12 20 14M140 43c7-3 12-7 16-13" stroke="#6aa5e8" strokeWidth="4" {...round} />
        <path d="M106 51l7 4 7-4 7 4 7-4" stroke="#c93434" strokeWidth="3.5" {...round} />
      </>
    ) : (
      <>
        <path d="M82 22c4 14 16 19 38 19s34-5 38-19" stroke="#6aa5e8" strokeWidth="9" {...round} />
        <path d="M80 73c8-6 22-7 40-7s32 1 40 7" stroke="#6aa5e8" strokeWidth="9" {...round} />
      </>
    )}
  </>
);

const Gut = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path
      d="M98 4c0 14 0 20 6 26 8-16 40-20 54 2 16 26 0 58-36 60-22 2-34-6-46-2L70 80c14-4 20 0 28-6-10-16-14-34-14-70Z"
      fill="#f6cfc9"
      stroke={ill ? '#c93434' : '#d79a92'}
      strokeWidth={ill ? 3 : 6}
      strokeLinejoin="round"
    />
    <path d="M104 66c16-6 34 4 52-6-4 16-18 24-36 25-10 0-18-2-24-4Z" fill="#e9d36b" opacity=".85" />
    {ill &&
      [
        [150, 34],
        [158, 52],
        [118, 84],
        [140, 78],
        [126, 30],
      ].map(([x, y]) => (
        <g key={`${x}/${y}`} fill="#c93434">
          <circle cx={x} cy={y} r="6" />
          <circle cx={x} cy={y} r="10" opacity=".22" />
        </g>
      ))}
  </>
);

const DRAW: Record<Picture, (p: { ill: boolean }) => React.ReactNode> = {
  vessel: Vessel,
  sugar: Sugar,
  cells: Cells,
  sleep: Sleep,
  joint: Joint,
  gut: Gut,
};

/** The same place in the body, healthy or ill. */
export function InsidePicture({ kind, ill }: { kind: Picture; ill: boolean }) {
  const Draw = DRAW[kind];
  return (
    <svg
      viewBox="0 0 240 100"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={ill ? 'Kasallikda' : 'Sog‘lom'}
      className="block h-[clamp(86px,13vw,150px)] w-full rounded-[11px]"
    >
      <Draw ill={ill} />
    </svg>
  );
}

/** Places on the drawing of a person, 200 × 400. */
const AT: Record<Spot, [x: number, y: number]> = {
  brain: [100, 27],
  head: [88, 24],
  eye: [92, 40],
  ear: [77, 42],
  nose: [100, 48],
  mouth: [100, 53],
  throat: [100, 68],
  heart: [108, 110],
  lungs: [84, 110],
  stomach: [110, 146],
  belly: [100, 165],
  kidney: [84, 158],
  bladder: [100, 194],
  muscle: [50, 130],
  hand: [164, 212],
  knee: [120, 292],
  kneeL: [80, 292],
  foot: [122, 380],
  vessel: [146, 150],
  body: [100, 130],
};

interface Mark {
  tag: string;
  at: Spot;
}
/** The signs of one side, from the top down, at least 30 apart. */
function placed(marks: Mark[]) {
  let last = -20;
  return [...marks]
    .sort((a, b) => AT[a.at][1] - AT[b.at][1])
    .map((m) => ({ ...m, y: (last = Math.max(AT[m.at][1] - 6, last + 30, 16)) }));
}

/** Numbers of the symptoms: a remark ("ko‘pincha belgi bo‘lmaydi") has none. */
export const numbered = (x: Illness) => {
  let n = 0;
  return x.symptoms.map((s) => ({ ...s, no: s.at ? ++n : 0 }));
};
export const LETTERS = 'ABCDEF';

/** A person: symptoms by number on the left, what it leads to by letter on the right. */
export function BodyMap({ illness: x }: { illness: Illness }) {
  const has = (...spots: Spot[]) => (spots.some((s) => x.organs.includes(s)) ? '#de5a55' : 'var(--k-dim)');
  const marks = (list: Mark[], left: boolean) =>
    placed(list).map((m) => {
      const [ax, ay] = AT[m.at];
      const side = left ? -20 : 220;
      const color = left ? 'var(--color-primary)' : '#b3322f';
      return (
        <g key={m.tag}>
          <path d={`M${side} ${m.y}H${left ? 18 : 182}L${ax} ${ay}`} stroke={color} strokeWidth="1.6" fill="none" />
          <circle cx={ax} cy={ay} r="4" fill={color} stroke="#fff" strokeWidth="1.6" />
          <circle cx={side} cy={m.y} r="12" fill={color} />
          <text x={side} y={m.y + 4.6} fontSize="13" fontWeight="600" textAnchor="middle" fill="#fff">
            {m.tag}
          </text>
        </g>
      );
    });
  return (
    <svg
      viewBox="-34 0 268 404"
      role="img"
      aria-label="Belgilar va oqibatlar tananing qayerida ekani"
      className="max-h-[350px] w-full"
    >
      <g fill="var(--k-avatar)">
        <circle cx="100" cy="36" r="25" />
        <rect x="90" y="54" width="20" height="26" rx="6" />
        <path d="M58 96c0-14 14-20 32-22h20c18 2 32 8 32 22l-8 52c-2 14 2 26 4 40 2 22-8 32-38 32s-40-10-38-32c2-14 6-26 4-40Z" />
      </g>
      <g stroke="var(--k-avatar)" {...round}>
        <path d="M66 92 50 146l-12 62M134 92l16 54 12 62" strokeWidth="18" />
        <path d="M83 208l-3 84-2 88M117 208l3 84 2 88" strokeWidth="29" />
        <path d="M76 389h-8M124 389h8" strokeWidth="15" />
      </g>
      <ellipse cx="100" cy="27" rx="16" ry="11" fill={has('brain')} />
      <circle cx="92" cy="42" r="2.6" fill={has('eye')} />
      <circle cx="108" cy="42" r="2.6" fill={has('eye')} />
      <path
        d="M94 88c-12 0-20 14-20 34 0 6 14 6 20 0ZM106 88c12 0 20 14 20 34 0 6-14 6-20 0Z"
        fill="var(--k-dim)"
        opacity=".6"
      />
      <path d="M106 122c-10-8-12-13-8-17 3-3 7-2 8 1 2-4 7-5 10-1 3 5-1 10-10 17Z" fill={has('heart')} />
      <path d="M98 132c2 8 12 2 18 6 8 6 2 20-10 20-8 0-12-2-16 0 6-4 6-14 8-26Z" fill={has('stomach')} />
      <path
        d="M80 152c-6 2-6 14 0 16 4 0 4-4 2-8 2-4 2-8-2-8ZM122 158c6 2 6 14 0 16-4 0-4-4-2-8-2-4-2-8 2-8Z"
        fill={has('kidney')}
      />
      <circle cx="80" cy="292" r="9" fill={has('knee', 'kneeL')} />
      <circle cx="120" cy="292" r="9" fill={has('knee', 'kneeL')} />
      {x.organs.includes('foot') && (
        <path d="M76 389h-8M124 389h8" stroke="#de5a55" strokeWidth="13" strokeLinecap="round" />
      )}
      {marks(
        numbered(x).flatMap((s) => (s.at ? [{ tag: String(s.no), at: s.at }] : [])),
        true,
      )}
      {marks(
        x.consequences.map((c, i) => ({ tag: LETTERS[i]!, at: c.at })),
        false,
      )}
    </svg>
  );
}
