/** Screen vocabulary (docs/ui.md 8). */
export type Stage = 'new' | 'no_answer' | 'callback' | 'ordered' | 'lost';
export type LostKind = 'refused' | 'unreachable' | 'spam' | 'duplicate';
export type PriceKind = 'lead' | 'standard' | 'base' | 'manual';
export type TaskKind = 'callback' | 'retry' | 'reminder' | 'check_order';

export const STAGES: Stage[] = ['new', 'no_answer', 'callback', 'ordered', 'lost'];

export const STAGE_LABEL: Record<Stage, string> = {
  new: 'Yangi',
  no_answer: 'Ko‘tarmadi',
  callback: 'Qayta qo‘ng‘iroq',
  ordered: 'Buyurtma chiqarildi',
  lost: 'Yo‘qotildi',
};

export const STAGE_VAR: Record<Stage, string> = { new: 'new', no_answer: 'na', callback: 'cb', ordered: 'ord', lost: 'lost' };

export function stageStyle(s: Stage): { dot: string; bg: string; fg: string } {
  const k = STAGE_VAR[s];
  return { dot: `var(--st-${k}-dot)`, bg: `var(--st-${k}-bg)`, fg: `var(--st-${k}-fg)` };
}

export const LOST_LABEL: Record<LostKind, string> = {
  refused: 'Rad etdi',
  unreachable: 'Bog‘lanib bo‘lmadi',
  spam: 'Spam yoki noto‘g‘ri raqam',
  duplicate: 'Dublikat',
};

export const PRICE_LABEL: Record<PriceKind, string> = { lead: 'Lid narxi', standard: 'Standart', base: 'Baza narxi', manual: 'Qo‘lda' };

export const TASK_LABEL: Record<TaskKind, string> = {
  callback: 'Qayta qo‘ng‘iroq',
  retry: 'Qayta urinish',
  reminder: 'Eslatma',
  check_order: 'Buyurtmani tekshirish',
};

export const ROLE_LABEL = { operator: 'Operator', manager: 'Ish boshqaruvchi', director: 'Direktor', admin: 'Admin' } as const;
export const SHIFT_LABEL = { morning: '1-smena (09:00–18:00)', evening: '2-smena (15:00–21:00)' } as const;
export const SHIFT_HOURS = { morning: [9, 18], evening: [15, 21] } as const;
