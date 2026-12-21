import Link from 'next/link';
import { cx } from '@/components/ui';

/** "Kesim" buttons above a report table (Operator, Mahsulot, …). */
export function CutNav<C extends string>({
  cuts,
  cut,
  hrefFor,
}: {
  cuts: readonly (readonly [C, string])[];
  cut: C;
  hrefFor: (cut: C) => string;
}) {
  return (
    <nav className="flex flex-wrap rounded-xl border border-line bg-card p-1" aria-label="Kesim">
      {cuts.map(([k, l]) => (
        <Link
          key={k}
          href={hrefFor(k)}
          aria-current={cut === k ? 'page' : undefined}
          className={cx(
            'flex min-h-8 items-center rounded-lg px-3 text-sm font-semibold',
            cut === k ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
          )}
        >
          {l}
        </Link>
      ))}
    </nav>
  );
}
