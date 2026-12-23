import Link from 'next/link';
import { segItem, segTrack } from '@/components/ui';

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
    <nav className={segTrack(true)} aria-label="Kesim">
      {cuts.map(([k, l]) => (
        <Link
          key={k}
          href={hrefFor(k)}
          aria-current={cut === k ? 'page' : undefined}
          className={segItem(cut === k, 'min-h-8 px-3')}
        >
          {l}
        </Link>
      ))}
    </nav>
  );
}
