import { ChevronDown } from 'lucide-react';

export interface Objection {
  id: string;
  /** null — for every product */
  product_id: string | null;
  question: string;
  answer: string;
}

/** B3.3: what the client says and what to answer, in the scripts of the card. The product's own answers come first. */
export function Objections({ rows, productIds }: { rows: Objection[]; productIds: string[] }) {
  const own = rows.filter((r) => r.product_id && productIds.includes(r.product_id));
  const list = [...own, ...rows.filter((r) => !r.product_id)];
  if (!list.length) return null;
  return (
    <section aria-label="E’tirozlarga javob" className="flex min-w-0 flex-col gap-[5px]">
      <h3 className="text-[15px] font-semibold">E’tirozlarga javob</h3>
      <ul className="flex max-w-[68ch] flex-col gap-1.5">
        {list.map((o) => (
          <li key={o.id} className="min-w-0">
            <details className="group rounded-[13px] border border-line bg-card">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[13px] px-[13px] py-2 text-[15px] font-medium [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1 break-words">{o.question}</span>
                <ChevronDown
                  className="size-4 shrink-0 text-subtle transition-transform group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="px-[13px] pb-3 text-[15px] leading-[1.55] break-words whitespace-pre-wrap">{o.answer}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
