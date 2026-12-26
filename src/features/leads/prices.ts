import { money } from '@/lib/format';

/** docs/loyiha.md 4.6, B2.3: three price tables. The database works the same sum out again and keeps it (table_price). */
export const PRICE_FORMATS = ['standard', 'lead', 'baza'] as const;
export type PriceFormat = (typeof PRICE_FORMATS)[number];
export const PRICE_LABEL: Record<PriceFormat, string> = { standard: 'Standard', lead: 'Lead', baza: 'Baza' };

/** The pieces the table has a sum for; more than that go by `above`, one piece by the product's own price. */
export const PRICE_QTY = [2, 3, 4, 5, 6] as const;
export type PriceTable = Record<PriceFormat, { totals: number[]; above: number }>;

interface Line {
  qty: number;
  /** one piece */
  price: number;
}

/** What these pieces cost together; null: nothing to offer, the sum is typed by hand. */
export function tableTotal(table: PriceTable, format: PriceFormat, lines: Line[]): number | null {
  const qty = lines.reduce((a, l) => a + l.qty, 0);
  if (qty < 2) return lines.find((l) => l.qty)?.price || null;
  const { totals, above } = table[format];
  return totals[qty - PRICE_QTY[0]] ?? qty * above;
}

/** A sum divided over the lines by what they cost apart, in whole thousands; the last line takes the rest. */
export function share(total: number, lines: Line[]): number[] {
  const priced = lines.some((l) => l.price > 0);
  const weights = lines.map((l) => l.qty * (priced ? l.price : 1));
  const all = weights.reduce((a, w) => a + w, 0);
  let left = total;
  return weights.map((w, i) => {
    const part = i === weights.length - 1 ? left : Math.floor((total * w) / all / 1000) * 1000;
    left -= part;
    return part;
  });
}

/** The table a client starts with: by the section the card is in (keep_order_price does the same). */
export const usualFormat = (pipeline: 'lidlar' | 'baza'): PriceFormat => (pipeline === 'baza' ? 'baza' : 'lead');

/** Which table the order was written by, and how far from it. Null: an order from before the tables.
 *  With the section of the card it also says when that is not the usual table: a cheaper one hides the difference. */
export function priceNote(
  format: PriceFormat | null,
  total: number,
  table: number | null,
  pipeline?: 'lidlar' | 'baza',
): string | null {
  if (!format) return null;
  const name = PRICE_LABEL[format];
  const usual = pipeline && usualFormat(pipeline);
  const other = usual && usual !== format ? ` (odatda ${PRICE_LABEL[usual]})` : '';
  if (table === null) return `${name}, jadvalda narx yo‘q${other}`;
  if (table === total) return `${name} narxi${other}`;
  return `${name} narxidan ${money(Math.abs(table - total))} ${total < table ? 'arzon' : 'qimmat'}${other}`;
}

/** What the ROP reads before the answer: the price, and a client of the Baza who has not bought here before.
 *  "CRM’da": a client from before the CRM has no orders in it. */
export function askNote(
  order: {
    price_format: PriceFormat | null;
    total: number;
    table_total: number | null;
    /** public.first_baza_order */
    first_order: boolean | null;
  },
  pipeline: 'lidlar' | 'baza',
): string | null {
  const price = priceNote(order.price_format, order.total, order.table_total, pipeline);
  return [price, order.first_order && 'CRM’da birinchi buyurtma'].filter(Boolean).join(' · ') || null;
}
