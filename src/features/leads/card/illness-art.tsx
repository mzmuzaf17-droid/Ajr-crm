import type { Picture } from './illness';

/** Drawings of the illness pages (U36, U37): schemes, not anatomy. Their colours are those of the body, the same in every theme. */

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

/** Fat on the wall of a vessel. */
const Plaque = ({ ill }: { ill: boolean }) => (
  <>
    <Tube top={18} bottom={82} />
    {ill && (
      <>
        <path d="M52 18c22 4 30 26 66 27s46-22 70-27Z" fill="#f0c868" />
        <path d="M60 82c24-3 34-17 62-18s44 14 66 18Z" fill="#f0c868" />
        <path d="M84 27c14 9 24 12 36 12M98 74c12-4 20-5 32-4" stroke="#d9a63c" strokeWidth="3" {...round} />
      </>
    )}
    {cells(
      ill
        ? [
            [20, 40],
            [36, 62],
            [84, 54],
            [122, 55],
            [206, 50],
          ]
        : [
            [24, 38],
            [70, 60],
            [118, 36],
            [160, 64],
            [208, 42],
          ],
    )}
  </>
);

/** A vein under the skin. */
const Vein = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbe6da" />
    <path d="M0 20h240" stroke="#eec3ac" strokeWidth="3" />
    {ill ? (
      <>
        <path
          d="M-6 62c22 0 24-22 46-22s22 34 46 34 24-38 48-38 24 38 48 38 24-22 64-20"
          stroke="#5b78c9"
          strokeWidth="24"
          {...round}
        />
        <path
          d="M-6 58c22 0 24-20 46-20s22 32 46 32 24-36 48-36 24 36 48 36 24-20 64-18"
          stroke="#9db1ea"
          strokeWidth="5"
          opacity=".8"
          {...round}
        />
      </>
    ) : (
      <>
        <path d="M-6 58h252" stroke="#5b78c9" strokeWidth="15" {...round} />
        <path d="M-6 54h252" stroke="#9db1ea" strokeWidth="3.5" opacity=".8" {...round} />
        <path d="M98 58h44m-8-6 8 6-8 6" stroke="#fff" strokeWidth="3" {...round} />
      </>
    )}
  </>
);

/** The thyroid and its hormone. */
const Gland = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <rect x="104" width="32" height="100" fill="#e9d9d4" />
    {[12, 32, 52, 72, 92].map((y) => (
      <path key={y} d={`M106 ${y}h28`} stroke="#d3bcb5" strokeWidth="4" {...round} />
    ))}
    <path
      d="M112 46c-8-26-38-30-42-6-4 26 10 46 26 42 10-3 10-14 16-18h16c6 4 6 15 16 18 16 4 30-16 26-42-4-24-34-20-42 6Z"
      fill={ill ? '#d8a39a' : '#d9605a'}
    />
    {(ill
      ? [
          [50, 60],
          [194, 40],
        ]
      : [
          [50, 60],
          [40, 32],
          [26, 78],
          [18, 48],
          [194, 40],
          [204, 68],
          [220, 30],
          [226, 56],
        ]
    ).map(([x, y]) => (
      <circle key={`${x}/${y}`} cx={x} cy={y} r="5.5" fill="#2f8f83" />
    ))}
  </>
);

/** The signal of the nerves. */
const Nerve = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#eef2fb" />
    <path
      d="M62 14c-18-4-32 8-30 22-12 6-12 24 0 30 0 14 16 22 28 16 6 8 20 6 22-4V24c-2-10-14-14-20-10Z"
      fill={ill ? '#f0b1ac' : '#cfd8f2'}
    />
    <path
      d="M62 14c-2 8 2 12 8 14M32 36c8-2 14 2 16 8M32 66c8 2 14-2 18-8M60 82c-2-8 2-12 8-14"
      stroke={ill ? '#c93434' : '#8c9dcb'}
      strokeWidth="3"
      {...round}
    />
    <path
      d={
        ill
          ? 'M96 50h10l6-30 10 62 10-70 10 72 10-60 8 44 8-34 8 24 6-8h38'
          : 'M96 50h18c8 0 8-12 16-12s8 24 16 24 8-24 16-24 8 12 16 12h42'
      }
      stroke={ill ? '#c93434' : '#2f5bd3'}
      strokeWidth="3.5"
      {...round}
    />
  </>
);

/** The inside of a bone: a dense net or a thin one. */
const Bone = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <rect x="16" y="14" width="208" height="72" rx="16" {...BONE} />
    {(ill
      ? [
          [52, 40, 15, 13],
          [92, 62, 17, 12],
          [98, 32, 13, 9],
          [136, 44, 17, 16],
          [174, 62, 16, 13],
          [184, 34, 14, 10],
          [56, 68, 11, 8],
          [134, 72, 11, 7],
        ]
      : [
          [44, 36, 5, 4],
          [64, 58, 5, 4],
          [84, 34, 5, 4],
          [104, 62, 5, 4],
          [120, 38, 5, 4],
          [142, 60, 5, 4],
          [160, 34, 5, 4],
          [180, 58, 5, 4],
          [198, 38, 5, 4],
          [40, 66, 4, 3],
        ]
    ).map(([x, y, rx, ry]) => (
      <ellipse key={`${x}/${y}`} cx={x} cy={y} rx={rx} ry={ry} fill={ill ? '#c98b6a' : '#d8bf92'} />
    ))}
    {ill && <path d="M150 14l-6 14 8 8-7 12" stroke="#c93434" strokeWidth="3" {...round} />}
  </>
);

/** Two vertebrae, the disc between them, the nerve behind. */
const Spine = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <rect x="50" y="-6" width="92" height="42" rx="9" {...BONE} />
    <rect x="50" y="64" width="92" height="42" rx="9" {...BONE} />
    <path
      d={
        ill
          ? 'M54 42h84c18-3 30 2 30 9s-12 11-30 8H54c-6-2-6-15 0-17Z'
          : 'M54 38h84c10 0 10 24 0 24H54c-10 0-10-24 0-24Z'
      }
      fill="#6aa5e8"
    />
    <path d={ill ? 'M176 0v36c0 6 6 8 6 14s-6 8-6 14v36' : 'M176 0v100'} stroke="#e2b23c" strokeWidth="10" {...round} />
    {ill && <path d="M196 38l12-8M200 50h16M196 62l12 8" stroke="#c93434" strokeWidth="3.5" {...round} />}
  </>
);

/** The large bowel. */
const Colon = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path d="M-8 50h256" stroke="#d79a92" strokeWidth="62" fill="none" />
    <path d="M-8 50h256" stroke="#f9ddd7" strokeWidth="50" fill="none" />
    {[34, 88, 142, 196].map((x) => (
      <path key={x} d={`M${x} 20c5 6 5 10 0 15M${x} 80c5-6 5-10 0-15`} stroke="#d79a92" strokeWidth="4" {...round} />
    ))}
    {ill ? (
      [
        [92, 50, 17],
        [122, 44, 15],
        [148, 56, 16],
        [176, 47, 15],
        [203, 53, 14],
      ].map(([x, y, r]) => <circle key={x} cx={x} cy={y} r={r} fill="#8a5a36" stroke="#6d4526" strokeWidth="2" />)
    ) : (
      <>
        <path d="M58 52c14-8 24 6 38 0s22-4 30 0" stroke="#a9764c" strokeWidth="18" {...round} />
        <path d="M156 50h44m-9-8 9 8-9 8" stroke="#a96f6c" strokeWidth="3.5" {...round} />
      </>
    )}
  </>
);

const Liver = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path
      d="M40 50c0-26 26-36 62-34 40 2 74 8 92 18 14 8 4 20-18 24-22 5-40 8-54 18-16 12-40 16-58 10-16-6-24-18-24-36Z"
      fill={ill ? '#d9a05c' : '#a8483f'}
    />
    <path d="M126 18c-4 18-6 34-2 52" stroke={ill ? '#b77c3a' : '#863329'} strokeWidth="3" {...round} />
    {ill &&
      [
        [64, 44, 8],
        [84, 66, 9],
        [92, 36, 7],
        [110, 54, 8],
        [142, 36, 8],
        [148, 54, 6],
        [170, 42, 7],
        [66, 66, 5],
      ].map(([x, y, r]) => <circle key={`${x}/${y}`} cx={x} cy={y} r={r} fill="#fbe7a6" opacity=".95" />)}
  </>
);

/** An airway cut across: the lining is thin or swollen. */
const Airway = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#eef6fb" />
    <circle cx="82" cy="50" r="42" fill="#c98b88" />
    <circle cx="82" cy="50" r="35" fill={ill ? '#e2726c' : '#f3b7b3'} />
    {ill ? (
      <path d="M82 36c6 6 14 4 13 11s2 14-7 15-14 3-17-4-6-9 0-13 6-8 11-9Z" fill="#fff" />
    ) : (
      <circle cx="82" cy="50" r="27" fill="#fff" />
    )}
    {(ill ? [50] : [32, 50, 68]).map((y) => (
      <path
        key={y}
        d={`M146 ${y}h62m-9-7 9 7-9 7`}
        stroke="#3f8fc4"
        strokeWidth={ill ? 2.5 : 4}
        strokeDasharray={ill ? '7 7' : undefined}
        {...round}
      />
    ))}
  </>
);

/** The bladder, the gland under it and the way out. */
const Prostate = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path d="M78 24c0-26 84-26 84 0 0 20-20 32-42 32s-42-12-42-32Z" fill="#f6cfc9" stroke="#d79a92" strokeWidth="4" />
    <path d={`M88 ${ill ? 14 : 30}c12 4 52 4 64 0 0 14-14 20-32 20s-32-6-32-20Z`} fill="#ecd264" />
    <ellipse cx="120" cy="72" rx={ill ? 46 : 26} ry={ill ? 23 : 15} fill={ill ? '#d9605a' : '#e6a29c'} />
    <path d="M120 50v54" stroke="#fff" strokeWidth={ill ? 9 : 14} {...round} />
    <path d="M120 48v56" stroke="#ecd264" strokeWidth={ill ? 2.5 : 9} {...round} />
  </>
);

const Womb = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path d="M92 26C74 14 56 16 46 34M148 26c18-12 36-10 46 8" stroke="#e6a29c" strokeWidth="8" {...round} />
    <ellipse cx="42" cy="46" rx="11" ry="9" fill="#f0c9a0" />
    <ellipse cx="198" cy="46" rx="11" ry="9" fill="#f0c9a0" />
    <path
      d="M88 22c18-10 46-10 64 0 8 24-14 34-18 52v26h-28V74C102 56 80 46 88 22Z"
      fill={ill ? '#d9605a' : '#e6a29c'}
    />
    <path d="M104 32c10-4 22-4 32 0-2 14-12 18-16 34-4-16-14-20-16-34Z" fill="#fbe1dc" />
    {ill && (
      <path
        d="M72 60l14-6M70 76l18-2M168 60l-14-6M170 76l-18-2M78 62l8-8M162 62l-8-8"
        stroke="#a42626"
        strokeWidth="3.5"
        {...round}
      />
    )}
  </>
);

const Kidney = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#fbf1ee" />
    <path d="M112 8c34-8 56 16 54 42s-26 48-54 40c-16-6-12-20-2-28 8-6 8-18 0-24-12-8-14-26 2-30Z" fill="#b0544b" />
    <path d="M128 34c10 4 10 28 0 32M144 28c12 10 12 34 0 44" stroke="#8c3c34" strokeWidth="3.5" {...round} />
    <path d="M118 50c-24 0-30 8-32 22l-3 34" stroke="#ecd264" strokeWidth="9" {...round} />
    {ill && (
      <>
        <path d="M78 60l8-7 10 4 2 11-8 7-11-4Z" fill="#8f8a80" stroke="#6a665d" strokeWidth="2" />
        <path d="M66 48l-9-7M60 64H47M66 80l-9 7" stroke="#c93434" strokeWidth="3.5" {...round} />
      </>
    )}
  </>
);

/** A hormone over the years. */
const Curve = ({ ill }: { ill: boolean }) => (
  <>
    <rect width="240" height="100" fill="#eef2fb" />
    <path d="M22 84h200M22 84V12" stroke="#a9b5d3" strokeWidth="2.5" {...round} />
    <path
      d={
        ill
          ? 'M30 26c14 0 14 22 28 22s12-22 26-14 14 30 28 26 14 14 34 16 40 2 70 2'
          : 'M30 44c12 0 12-20 24-20s12 34 24 34 12-34 24-34 12 34 24 34 12-34 24-34 12 34 24 34 12-20 24-20'
      }
      stroke={ill ? '#c93434' : '#2f8f83'}
      strokeWidth="4"
      {...round}
    />
  </>
);

const DRAW: Record<Picture, (p: { ill: boolean }) => React.ReactNode> = {
  vessel: Vessel,
  sugar: Sugar,
  cells: Cells,
  sleep: Sleep,
  joint: Joint,
  gut: Gut,
  plaque: Plaque,
  vein: Vein,
  gland: Gland,
  nerve: Nerve,
  bone: Bone,
  spine: Spine,
  colon: Colon,
  liver: Liver,
  airway: Airway,
  prostate: Prostate,
  womb: Womb,
  kidney: Kidney,
  curve: Curve,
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
