'use client';
import { cardAction } from './card-keys';

/** "Hammasi N ta": opens "Zakazlar" on the right side of the card. */
export function OrdersLink({ n }: { n: number }) {
  return (
    <button
      type="button"
      onClick={() => cardAction('orders')}
      className="-mr-1.5 min-h-7 rounded-full px-1.5 text-xs font-semibold text-primary hover:underline max-lg:min-h-9"
    >
      Hammasi {n} ta
    </button>
  );
}
