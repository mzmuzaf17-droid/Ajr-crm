import { isCustomStage, OPEN_STAGES, STAGE_LABEL, type Stage } from '@/lib/labels';

export type Action = Exclude<Stage, 'new'>;

/** Which stages a lead can move to from its current one (the database checks the same). */
export function allowedActions(stage: Stage, isAdmin: boolean): Action[] {
  // Admin-added open stages work like "Qayta aloqa" (B2).
  const custom = OPEN_STAGES.filter(isCustomStage) as Action[];
  if (stage === 'success') return [];
  if (stage === 'confirmed') return isAdmin ? ['consulting', 'callback', 'almost', ...custom, 'refused'] : [];
  if (stage === 'refused' || stage === 'invalid') return ['consulting', 'callback', 'almost', ...custom, 'confirmed'];
  return (['no_answer', 'consulting', 'callback', 'almost', ...custom, 'confirmed', 'refused'] as Action[]).filter(
    (a) =>
      a !== stage || a === 'no_answer' || a === 'consulting' || a === 'callback' || a === 'almost' || isCustomStage(a),
  );
}

export type DropMode = { kind: 'same' } | { kind: 'direct' } | { kind: 'form' } | { kind: 'blocked'; reason: string };

/**
 * Kanban: what happens when a card from `from` is dropped on column `to`.
 * "Ko‘tarmadi" needs nothing and is saved at once; other stages ask for their details first (docs/loyiha.md 4.2).
 */
export function dropMode(from: Stage, to: Stage, isAdmin: boolean): DropMode {
  if (from === to) return { kind: 'same' };
  if (to === 'new') return { kind: 'blocked', reason: `"${STAGE_LABEL.new}" ga qaytarib bo‘lmaydi` };
  if (from === 'success' || to === 'success')
    return { kind: 'blocked', reason: `"${STAGE_LABEL.success}" etapni buyurtma natijasi belgilaydi` };
  if (from === 'confirmed' && !isAdmin)
    return { kind: 'blocked', reason: 'Berilgan buyurtmani faqat admin qaytara oladi' };
  if (!allowedActions(from, isAdmin).includes(to))
    return { kind: 'blocked', reason: `"${STAGE_LABEL[from]}" dan "${STAGE_LABEL[to]}" ga o‘tkazib bo‘lmaydi` };
  return to === 'no_answer' ? { kind: 'direct' } : { kind: 'form' };
}
