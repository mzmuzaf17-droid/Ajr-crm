import { ShieldAlert } from 'lucide-react';
import { CAUTION_LABEL, groupCautions, type Caution } from './caution-rows';

/** B3.1: what to be careful about for this client and these products. Warns only; it never blocks the sale. */
export function Cautions({
  rows,
  productIds,
  products,
  ask = true,
}: {
  rows: Caution[];
  productIds: string[];
  products: { id: string; name: string }[];
  /** also list the questions not asked yet (open leads) */
  ask?: boolean;
}) {
  const g = groupCautions(rows, productIds, new Map(products.map((p) => [p.id, p.name])));
  const asks = ask ? g.ask : [];
  if (!g.warn.length && !asks.length) return null;
  return (
    <section
      aria-label="Ehtiyot bo‘ling"
      className="flex min-w-0 flex-col gap-1.5 rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-xs leading-5 text-warning-strong"
    >
      {g.warn.length > 0 && (
        <>
          <h2 className="flex items-center gap-1.5 text-[13px] font-semibold">
            <ShieldAlert className="size-4 shrink-0" aria-hidden /> Ehtiyot bo‘ling
          </h2>
          <ul className="flex flex-col gap-1">
            {g.warn.map((w) => (
              <li key={w.kind} className="min-w-0 break-words">
                <b>
                  {CAUTION_LABEL[w.kind]}: {w.answer}
                </b>
                {w.rules.map((r) => (
                  <span key={r.product} className="block whitespace-pre-wrap">
                    {r.product}: {r.rule}
                  </span>
                ))}
                {!w.rules.length && (
                  <span className="block">Qoida yozilmagan. Avval shifokor bilan maslahatlashsin.</span>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {asks.length > 0 && (
        <p className="min-w-0 break-words">
          <b>Mijozdan so‘rang:</b> {asks.map((a) => CAUTION_LABEL[a.kind].toLowerCase()).join(', ')}
        </p>
      )}
    </section>
  );
}
