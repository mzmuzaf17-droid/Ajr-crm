import { ChevronDown } from 'lucide-react';
import { cx } from '@/components/ui';

export interface Objection {
  id: string;
  /** null — for every product */
  product_id: string | null;
  question: string;
  answer: string;
}

/** B3.3: what the client says and what to answer, in the call panel of the card's scripts. The product's own answers come first. */
export function Objections({
  rows,
  product,
  className,
}: {
  rows: Objection[];
  /** the lead's product; null: only the general answers */
  product: string | null;
  className?: string;
}) {
  const list = [...(product ? rows.filter((r) => r.product_id === product) : []), ...rows.filter((r) => !r.product_id)];
  if (!list.length) return null;
  return (
    <section aria-label="E’tirozlarga javob" className={cx('flex min-w-0 flex-col gap-[5px]', className)}>
      <h4 className="text-[14.5px] font-semibold">E’tirozlarga javob</h4>
      <ul className="flex max-h-80 max-w-[68ch] flex-col gap-1.5 overflow-y-auto [scrollbar-width:thin]">
        {list.map((o) => (
          <li key={o.id} className="min-w-0">
            <details className="group rounded-[9px] border border-line bg-card">
              <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-[9px] px-[11px] py-1.5 text-[14px] max-[700px]:min-h-11 font-medium [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 break-words">{o.question}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="px-[11px] pb-2.5 text-[14px] leading-[1.5] break-words whitespace-pre-wrap">{o.answer}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
