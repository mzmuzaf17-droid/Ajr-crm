import { describe, expect, it } from 'vitest';
import { askNote, priceNote, share, tableTotal, type PriceTable } from './prices';

/** docs/loyiha.md 4.6 */
const TABLE: PriceTable = {
  standard: { totals: [600_000, 900_000, 1_000_000, 1_200_000, 1_400_000], above: 230_000 },
  lead: { totals: [700_000, 1_000_000, 1_200_000, 1_350_000, 1_500_000], above: 250_000 },
  baza: { totals: [550_000, 800_000, 950_000, 1_150_000, 1_350_000], above: 225_000 },
};
const line = (qty: number, price = 400_000) => ({ qty, price });

describe('tableTotal', () => {
  it.each([
    ['standard', 4, 1_000_000],
    ['lead', 2, 700_000],
    ['lead', 6, 1_500_000],
    ['lead', 7, 1_750_000],
    ['baza', 3, 800_000],
    ['baza', 10, 2_250_000],
  ] as const)('%s: %i pieces cost %i', (format, qty, sum) => {
    expect(tableTotal(TABLE, format, [line(qty)])).toBe(sum);
  });

  it('counts the pieces of all products together', () => {
    expect(tableTotal(TABLE, 'lead', [line(2), line(2)])).toBe(1_200_000);
  });

  it('one piece costs what the product costs; without a price there is nothing to offer', () => {
    expect(tableTotal(TABLE, 'baza', [line(1, 420_000)])).toBe(420_000);
    expect(tableTotal(TABLE, 'baza', [line(1, 0)])).toBeNull();
    expect(tableTotal(TABLE, 'baza', [])).toBeNull();
  });
});

describe('share', () => {
  it.each([
    [700_000, [line(1), line(1)], [350_000, 350_000]],
    [1_000_000, [line(1), line(1), line(1)], [333_000, 333_000, 334_000]],
    [1_200_000, [line(3), line(1)], [900_000, 300_000]],
    // a dearer product takes a bigger part
    [900_000, [line(1, 600_000), line(1, 300_000)], [600_000, 300_000]],
    // no prices to go by: by pieces
    [900_000, [line(2, 0), line(1, 0)], [600_000, 300_000]],
    [0, [line(2), line(1)], [0, 0]],
    [500, [line(1)], [500]],
  ])('%i over the lines', (total, lines, parts) => {
    expect(share(total, lines)).toEqual(parts);
  });

  it('never loses a so‘m', () => {
    const lines = [line(3), line(2, 390_000), line(1, 0)];
    for (const total of [7, 999, 1_234_567, 10_000_000_000])
      expect(share(total, lines).reduce((a, b) => a + b, 0)).toBe(total);
  });
});

describe('priceNote', () => {
  it.each([
    [700_000, 700_000, 'Lead narxi'],
    [600_000, 700_000, 'Lead narxidan 100 000 so‘m arzon'],
    [750_000, 700_000, 'Lead narxidan 50 000 so‘m qimmat'],
    [750_000, null, 'Lead, jadvalda narx yo‘q'],
  ])('%i against %s', (total, table, text) => {
    expect(priceNote('lead', total, table)?.replace(/\s/g, ' ')).toBe(text);
  });

  it('says when it is not the table this client starts with', () => {
    expect(priceNote('baza', 550_000, 550_000, 'lidlar')).toBe('Baza narxi (odatda Lead)');
    expect(priceNote('standard', 550_000, 600_000, 'baza')).toMatch(/^Standard narxidan .* arzon \(odatda Baza\)$/);
    expect(priceNote('lead', 700_000, 700_000, 'lidlar')).toBe('Lead narxi');
  });

  it('says nothing about an order from before the three tables', () => {
    expect(priceNote(null, 700_000, null)).toBeNull();
  });
});

describe('askNote', () => {
  const order = { price_format: 'baza', total: 550_000, table_total: 550_000, first_order: false } as const;
  it('adds that the client has not bought here before', () => {
    expect(askNote(order, 'baza')).toBe('Baza narxi');
    expect(askNote({ ...order, first_order: true }, 'baza')).toBe('Baza narxi · CRM’da birinchi buyurtma');
  });

  it('says it also for an order from before the three tables; otherwise there is nothing to say', () => {
    const old = { ...order, price_format: null, table_total: null };
    expect(askNote({ ...old, first_order: true }, 'baza')).toBe('CRM’da birinchi buyurtma');
    expect(askNote({ ...old, first_order: null }, 'baza')).toBeNull();
  });
});
