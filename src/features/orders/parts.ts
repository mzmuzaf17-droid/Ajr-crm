import type { OrderStep } from '@/features/delivery/rules';

/**
 * B1.5 "Buyurtmalar" (docs/loyiha.md 17): the tabs of the page. Every order is in "Hammasi" and in one other tab:
 * the ROP's answer (waiting, or sent back to fix), the logistics, the courier, Uspeshka, and Atkaz (a cancelled order
 * ended without a sale too).
 */
export const ORDER_PARTS = [
  { key: 'hammasi', label: 'Hammasi', steps: null },
  { key: 'rop', label: 'ROP tasdig‘ida', steps: ['waiting', 'rejected'] },
  { key: 'logistika', label: 'Logistikada', steps: ['give'] },
  { key: 'kuryer', label: 'Kuryerda', steps: ['way'] },
  { key: 'uspeshka', label: 'Uspeshka', steps: ['won'] },
  { key: 'atkaz', label: 'Atkaz', steps: ['lost', 'canceled'] },
] as const satisfies readonly { key: string; label: string; steps: readonly OrderStep[] | null }[];

export type OrderPart = (typeof ORDER_PARTS)[number];
export type PartKey = OrderPart['key'];

/** "Jarayonda": the order is still on its way (the ROP, the logistics or the courier has it). */
export const IN_PROCESS: readonly OrderStep[] = ['waiting', 'rejected', 'give', 'way'];

export const partOf = (key: string | undefined): OrderPart => ORDER_PARTS.find((p) => p.key === key) ?? ORDER_PARTS[0];

/** The tab an order is counted in. */
export function partKeyOf(step: OrderStep): Exclude<PartKey, 'hammasi'> {
  const p = ORDER_PARTS.find((x) => x.steps && (x.steps as readonly OrderStep[]).includes(step));
  return (p?.key ?? 'atkaz') as Exclude<PartKey, 'hammasi'>;
}
