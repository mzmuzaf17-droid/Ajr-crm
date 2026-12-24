import { PRICE_HINT } from '@/lib/labels';

/** docs/loyiha.md 4.6: what this many pieces cost in the price table. The sum itself is typed by hand. */
export function tablePrice(qty: number): number | null {
  const exact = PRICE_HINT.find(([q]) => q === `${qty} dona`)?.[1];
  if (exact) return exact;
  return qty >= 6 ? qty * PRICE_HINT.find(([q]) => q.startsWith('6'))![1] : null;
}
