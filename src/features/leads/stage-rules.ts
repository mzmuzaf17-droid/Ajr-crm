import type { DeliveryState } from '@/features/delivery/rules';
import { LANE_LABEL, type Lane, type Stage } from '@/lib/labels';

export type Action = Exclude<Stage, 'new'>;

/** The lane a lead stands in: an order marked Uspeshka has its own (B1.4). */
export const laneOf = (l: { stage: Stage; order_delivery: DeliveryState | null }): Lane =>
  l.stage === 'confirmed' && l.order_delivery === 'delivered' ? 'won' : l.stage;

/**
 * Which stages a lead can move to from its current one (the database checks the same).
 * `delivery`: an order with the courier, or taken by the client, holds the lead in its stage.
 */
export function allowedActions(stage: Stage, isAdmin: boolean, delivery: DeliveryState | null = null): Action[] {
  if (delivery === 'with_courier' || delivery === 'delivered') return [];
  if (stage === 'confirmed') return isAdmin ? ['consulting', 'callback', 'almost', 'refused'] : [];
  if (stage === 'refused' || stage === 'invalid') return ['consulting', 'callback', 'almost', 'confirmed'];
  return (['no_answer', 'consulting', 'callback', 'almost', 'confirmed', 'refused', 'invalid'] as Action[]).filter(
    (a) => a !== stage || a === 'no_answer' || a === 'consulting' || a === 'callback' || a === 'almost',
  );
}

export type DropMode = { kind: 'same' } | { kind: 'direct' } | { kind: 'form' } | { kind: 'blocked'; reason: string };

/**
 * Kanban: what happens when a card from `from` is dropped on column `to`.
 * "Ko‘tarmadi" needs nothing and is saved at once; other stages ask for their details first (docs/loyiha.md 4.2).
 */
export function dropMode(from: Stage, to: Lane, isAdmin: boolean): DropMode {
  if (from === to) return { kind: 'same' };
  if (to === 'won') return { kind: 'blocked', reason: 'Uspeshkani logistika belgilaydi' };
  if (to === 'new') return { kind: 'blocked', reason: `"${LANE_LABEL.new}" ga qaytarib bo‘lmaydi` };
  if (from === 'confirmed' && !isAdmin) return { kind: 'blocked', reason: 'Zakazni faqat admin qaytara oladi' };
  if (!allowedActions(from, isAdmin).includes(to))
    return { kind: 'blocked', reason: `"${LANE_LABEL[from]}" dan "${LANE_LABEL[to]}" ga o‘tkazib bo‘lmaydi` };
  return to === 'no_answer' ? { kind: 'direct' } : { kind: 'form' };
}
