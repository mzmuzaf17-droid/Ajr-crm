import { ChevronDown, MessageCircleQuestion } from 'lucide-react';

export interface Objection {
  id: string;
  /** null — for every product */
  product_id: string | null;
  question: string;
  answer: string;
}

const row =
  'flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-1.5 py-1.5 hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary max-lg:min-h-11 [&::-webkit-details-marker]:hidden';

/** B3.3: what the client says and what to answer. Closed until needed; the product's own answers come first. */
export function Objections({ rows, productIds }: { rows: Objection[]; productIds: string[] }) {
  const own = rows.filter((r) => r.product_id && productIds.includes(r.product_id));
  const list = [...own, ...rows.filter((r) => !r.product_id)];
  if (!list.length) return null;
  return (
    <details className="group/all min-w-0 rounded-xl border border-line px-1.5 py-1" data-objections>
      <summary className={`${row} text-[13px] font-semibold`}>
        <MessageCircleQuestion className="size-4 shrink-0 text-primary-strong" aria-hidden />
        <span className="min-w-0 flex-1">E’tirozlarga javob</span>
        <span className="text-xs text-subtle tabular-nums">{list.length}</span>
        <ChevronDown
          className="size-4 shrink-0 text-subtle transition-transform group-open/all:rotate-180"
          aria-hidden
        />
      </summary>
      <ul className="flex flex-col border-t border-line pt-1">
        {list.map((o) => (
          <li key={o.id} className="min-w-0">
            <details className="group/one">
              <summary className={`${row} text-[13px]`}>
                <span className="min-w-0 flex-1 break-words">{o.question}</span>
                <ChevronDown
                  className="size-3.5 shrink-0 text-subtle transition-transform group-open/one:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="px-1.5 pb-2 text-[13px] leading-5 break-words whitespace-pre-wrap text-fg">{o.answer}</p>
            </details>
          </li>
        ))}
      </ul>
    </details>
  );
}
