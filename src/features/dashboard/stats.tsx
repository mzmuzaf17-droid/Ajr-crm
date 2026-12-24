import { cx } from '@/components/ui';
import { panel } from './styles';

export interface Stat {
  label: string;
  value: string;
  sub?: string;
}

/** Four numbers in one strip: the name, the number, and one small line under it. Two by two on a phone. */
export function Stats({ label, items }: { label: string; items: [Stat, Stat, Stat, Stat] }) {
  return (
    <section
      data-panel
      aria-label={label}
      className={cx(panel, 'grid flex-none grid-cols-2 gap-y-4 py-4 @min-[900px]:grid-cols-4')}
    >
      {items.map((s, i) => (
        <div
          key={s.label}
          data-stat={s.label}
          className={cx(
            'min-w-0 border-line px-4 @min-[900px]:px-[18px] @min-[1160px]:px-6',
            i % 2 === 1 && 'border-l',
            i === 2 && '@min-[900px]:border-l',
          )}
        >
          <div className="text-[13px] leading-[18px] text-subtle">{s.label}</div>
          <div
            data-value
            className="text-[18px] leading-7 font-semibold tracking-tight tabular-nums @min-[430px]:text-[22px] @min-[430px]:leading-8 @min-[430px]:tracking-normal @min-[1160px]:text-2xl @min-[1160px]:leading-8"
          >
            {s.value}
          </div>
          <div className="min-h-[18px] text-[13px] leading-[18px] text-subtle tabular-nums">{s.sub}</div>
        </div>
      ))}
    </section>
  );
}
