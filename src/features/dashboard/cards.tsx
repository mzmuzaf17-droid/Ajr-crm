import { ArrowRight, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties, ReactNode } from 'react';
import { cx } from '@/components/ui';
import { CardPop } from './card-pop';
import { curve, sparkValues, type Point } from './curve';

/**
 * The five numbers of the month (U40, docs/loyiha.md 15), from the approved picture: an icon, a name, a big number,
 * a small line of the month and one short note. The whole card opens what it counts; the first one opens under itself.
 */
export type Tone = 'main' | 'lead' | 'near' | 'order' | 'ok';
export interface Card {
  tone: Tone;
  icon: LucideIcon;
  label: string;
  value: string;
  unit?: string;
  /** against the same day of last month */
  growth?: { up: boolean; value: string } | null;
  note: string;
  /** one number for every day of the month so far */
  days: number[];
}
export type LinkCard = Card & { href: string };

const box = 'group block w-full rounded-[18px] text-left @min-[230px]:rounded-[20px]';

export function Cards({ main, detail, items }: { main: Card; detail: ReactNode; items: LinkCard[] }) {
  return (
    <section aria-label="Shu oy" className="flex-none">
      <ul className="grid grid-cols-2 gap-2 @min-[900px]:grid-cols-[264px_repeat(4,minmax(0,1fr))] @min-[900px]:gap-3 @min-[1040px]:grid-cols-[290px_repeat(4,minmax(0,1fr))] @min-[1160px]:grid-cols-[356px_repeat(4,minmax(0,1fr))]">
        <li data-stat={main.label} className="@container relative z-10 min-w-0 @max-[900px]:col-span-2">
          <CardPop label={main.label} className={box} face={<Face c={main} />}>
            {detail}
          </CardPop>
        </li>
        {items.map((c) => (
          <li key={c.label} data-stat={c.label} className="@container min-w-0">
            <Link href={c.href} className={box}>
              <Face c={c} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Face({ c }: { c: Card }) {
  const main = c.tone === 'main';
  const look: CSSProperties = main
    ? { background: 'var(--kpi-main)', boxShadow: 'var(--kpi-main-shadow)' }
    : {
        background: `linear-gradient(102deg, var(--kpi-base) 38%, var(--kpi-${c.tone}))`,
        boxShadow: 'var(--kpi-edge), var(--n-strip-shadow)',
      };
  return (
    <span
      style={look}
      className={cx(
        'relative flex h-[124px] flex-col rounded-[inherit] px-[13px] pt-[13px] pb-2.5 @min-[230px]:px-4',
        main ? 'text-white' : 'text-fg',
      )}
    >
      {main && <Bars />}
      <span className="relative flex h-8 items-center gap-[9px] @min-[230px]:gap-2.5">
        <span
          aria-hidden
          className="flex size-8 flex-none items-center justify-center rounded-[10px] @max-[164px]:hidden"
          style={
            main
              ? { background: 'rgb(255 255 255 / 0.2)' }
              : { background: `var(--kpi-${c.tone}-chip)`, color: `var(--kpi-${c.tone}-ic)` }
          }
        >
          <c.icon className="size-[17px]" />
        </span>
        <span className="text-[13px] leading-4 font-semibold @min-[230px]:text-sm @min-[230px]:leading-4">
          {c.label}
        </span>
      </span>
      <span className="relative flex h-[43px] items-start justify-between gap-2.5">
        <span
          data-value
          className={cx(
            'mt-[3px] flex-none leading-9 font-semibold tracking-[-0.02em] whitespace-nowrap',
            main ? 'text-[27px] @min-[320px]:text-[30px]' : 'text-[29px] @min-[230px]:text-[32px]',
          )}
        >
          {c.value}
          {c.unit && (
            <span
              className={cx(
                'ml-1.5 text-base font-medium tracking-normal',
                main ? 'text-[var(--kpi-main-sub)]' : 'text-subtle',
              )}
            >
              {c.unit}
            </span>
          )}
        </span>
        <Spark tone={c.tone} days={c.days} />
      </span>
      <span className="relative flex h-[26px] items-center justify-between gap-2 @min-[230px]:-mr-1">
        <span
          className={cx(
            'min-w-0 truncate text-[12.5px] leading-[18px] @min-[230px]:text-[13px]',
            main ? 'text-[var(--kpi-main-sub)]' : 'text-subtle',
          )}
        >
          {c.growth && (
            <span title="O‘tgan oyning shu kuniga nisbatan" className="mr-1.5 @min-[230px]:mr-2">
              <b className={c.growth.up ? 'text-success-strong' : 'text-fg'}>
                <span aria-hidden>{c.growth.up ? '↑' : '↓'} </span>
                {c.growth.value}
              </b>
              <span className="sr-only"> o‘tgan oyning shu kunidan {c.growth.up ? 'ko‘p' : 'kam'},</span>
            </span>
          )}
          {c.note}
        </span>
        <span
          aria-hidden
          className={cx(
            'flex h-[26px] flex-none items-center justify-center gap-[5px] rounded-[13px] text-[12.5px] font-semibold @max-[179px]:hidden',
            main
              ? 'w-[26px] bg-white/[0.17] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.34)] group-hover:bg-white/[0.28] @min-[320px]:w-auto @min-[320px]:pr-2.5 @min-[320px]:pl-[11px]'
              : 'w-[26px] bg-[var(--kpi-pill)] group-hover:bg-n-strip @min-[230px]:w-auto @min-[230px]:pr-2.5 @min-[230px]:pl-[11px]',
          )}
        >
          <span className={main ? 'hidden @min-[320px]:inline' : 'hidden @min-[230px]:inline'}>Batafsil</span>
          <ArrowRight className="size-[13px]" />
        </span>
      </span>
    </span>
  );
}

const H = 42;

/** The month so far in one small line that fades out at its end. Drawn in 100 × 42 and stretched to the room left. */
function Spark({ tone, days }: { tone: Tone; days: number[] }) {
  const v = sparkValues(days);
  const high = Math.max(...v);
  const low = Math.min(...v) * 0.6;
  const p: Point[] = v.map((n, i) => [
    (86 * i) / (v.length - 1),
    3 + (H * 0.78 - 3) * (1 - (n - low) / (high - low || 1)),
  ]);
  const line = curve(p);
  const end = p.at(-1)![1];
  const ink = tone === 'main' ? '#ffffff' : `var(--kpi-${tone}-ln)`;
  const id = `spark-${tone}`;
  return (
    <svg
      aria-hidden
      viewBox={`0 0 100 ${H}`}
      preserveAspectRatio="none"
      className="mt-px h-[42px] max-w-[116px] min-w-0 flex-1 overflow-visible"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={ink} stopOpacity="0.3" />
          <stop offset="1" stopColor={ink} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path
        d={`${line} C91,${end} 95,${end + H * 0.1} 100,${end + H * 0.24} L100,${H} L0,${H} Z`}
        fill={`url(#${id})`}
      />
      <path
        d={line}
        fill="none"
        stroke={ink}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Quiet columns in the corner of the dark card: a decoration, not a chart. */
function Bars() {
  return (
    <svg
      aria-hidden
      width="190"
      height="86"
      viewBox="0 0 190 86"
      className="absolute right-0 bottom-0 rounded-br-[20px]"
    >
      {[20, 34, 28, 48, 40, 60, 52, 74, 66].map((h, i) => (
        <rect key={h} x={4 + 20 * i} y={86 - h} width="16" height={h + 8} rx="4" fill="#ffffff" fillOpacity="0.06" />
      ))}
    </svg>
  );
}
