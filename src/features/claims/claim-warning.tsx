'use client';
import { TriangleAlert } from 'lucide-react';
import { createContext, useContext, useMemo } from 'react';
import { findClaims, type ClaimRule } from './match';

const Rules = createContext<ClaimRule[]>([]);

/** The admin's list, given once by the app layout to every form below it. */
export function ClaimRulesProvider({ rules, children }: { rules: ClaimRule[]; children: React.ReactNode }) {
  return <Rules.Provider value={rules}>{children}</Rules.Provider>;
}

/** B3.2: shown under a text box while it holds a forbidden promise. Warns only; saving is never blocked. */
export function ClaimWarning({ text }: { text: string }) {
  const rules = useContext(Rules);
  const hits = useMemo(() => findClaims(text, rules), [text, rules]);
  return (
    // Always in the page, so a screen reader hears the warning when it appears.
    <div role="status" aria-label="Taqiqlangan va’da" className={hits.length ? undefined : 'sr-only'}>
      {hits.length > 0 && (
        <div className="flex max-h-28 min-w-0 gap-1.5 overflow-y-auto rounded-xl border border-warning-line bg-warning-soft px-3 py-1.5 text-xs leading-5 text-warning-strong">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <ul className="min-w-0">
            {hits.map((h, i) => (
              <li key={i} className="break-words">
                <b>Mijozga va’da qilmang: “{h.found}”.</b> {h.hint}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
