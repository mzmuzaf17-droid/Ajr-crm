/** Screen vocabulary (docs/loyiha.md 5). */
export type Stage = 'new' | 'no_answer' | 'consulting' | 'callback' | 'almost' | 'confirmed' | 'refused' | 'invalid';
export type LostReason = 'expensive' | 'distrust' | 'not_needed' | 'bought_elsewhere' | 'other' | 'wrong_number' | 'duplicate';
export type TaskKind = 'call' | 'retry' | 'callback' | 'other';
export type SourceKind = 'manual' | 'website' | 'facebook' | 'instagram' | 'telegram' | 'other';
export type Role = 'operator' | 'rop' | 'admin' | 'logistics';
/** Everybody who works in the CRM; pages open to all but the logistics unless they say otherwise (requireMe). */
export const STAFF_ROLES: Role[] = ['operator', 'rop', 'admin', 'logistics'];

export const STAGES: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost', 'confirmed', 'refused', 'invalid'];
export const OPEN_STAGES: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost'];
export const CLOSED_STAGES: Stage[] = ['confirmed', 'refused', 'invalid'];

export const STAGE_LABEL: Record<Stage, string> = {
  new: 'Yangi lead',
  no_answer: 'Ko‘tarmadi',
  consulting: 'Maslahatlashadi',
  callback: 'Qayta aloqa',
  almost: 'Most zakaz',
  confirmed: 'Zakaz',
  refused: 'Atkaz',
  invalid: 'Spam',
};

/** One-line meaning under each stage (stage picker). */
export const STAGE_HINT: Record<Stage, string> = {
  new: 'Hali qo‘ng‘iroq qilinmagan',
  no_answer: 'Avtomatik: +1 soat, +3 soat, ertaga',
  consulting: 'Oila yoki shifokor bilan',
  callback: 'Mijoz vaqt aytdi',
  almost: 'Oladi, sanasi keyinroq',
  confirmed: 'Zakaz ROP tasdig‘iga boradi',
  refused: 'Sababi bilan yopiladi',
  invalid: 'Noto‘g‘ri raqam yoki dubl',
};

/** Badge mark: funnel position, or ✓ ✕ ⊘ for closing stages. */
export const STAGE_MARK: Record<Stage, string> = { new: '1', no_answer: '2', consulting: '3', callback: '4', almost: '5', confirmed: '✓', refused: '✕', invalid: '⊘' };

/** A lane of the board: the stages, and the orders the logistics marked as Uspeshka (their stage stays "Zakaz"). */
export type Lane = Stage | 'won';
export const LANES: Lane[] = [...STAGES.slice(0, 6), 'won', ...STAGES.slice(6)];
export const LANE_LABEL: Record<Lane, string> = { ...STAGE_LABEL, won: 'Uspeshka' };

const STAGE_VAR: Record<Lane, string> = {
  new: 'new',
  no_answer: 'na',
  consulting: 'cons',
  callback: 'cb',
  almost: 'alm',
  confirmed: 'ord',
  won: 'won',
  refused: 'lost',
  invalid: 'inv',
};

/** `solid` carries white text; only inside `.nv` (globals.css). */
export function stageStyle(s: Lane): { dot: string; bg: string; fg: string; solid: string } {
  const k = STAGE_VAR[s];
  return {
    dot: `var(--st-${k}-dot)`,
    bg: `var(--st-${k}-bg)`,
    fg: `var(--st-${k}-fg)`,
    solid: `var(--st-${k}-solid)`,
  };
}

export const REFUSE_REASONS: LostReason[] = ['expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other'];
export const INVALID_REASONS: LostReason[] = ['wrong_number', 'duplicate'];
export const REASON_LABEL: Record<LostReason, string> = {
  expensive: 'Qimmat',
  distrust: 'Ishonmadi',
  not_needed: 'Kerak emas',
  bought_elsewhere: 'Boshqa joydan oldi',
  other: 'Boshqa',
  wrong_number: 'Noto‘g‘ri raqam',
  duplicate: 'Dubl',
};

export const TASK_LABEL: Record<TaskKind, string> = {
  call: 'Qo‘ng‘iroq qilish',
  retry: 'Ko‘tarmadi, qayta urinish',
  callback: 'Qayta qo‘ng‘iroq',
  other: 'Vazifa',
};

export const SOURCE_LABEL: Record<SourceKind, string> = {
  manual: 'Qo‘lda',
  website: 'Sayt',
  facebook: 'Facebook',
  instagram: 'Instagram',
  telegram: 'Telegram',
  other: 'Boshqa',
};

/** Suggestions for "Viloyat" (free text is still allowed: district, city). */
export const REGIONS = [
  'Toshkent shahri',
  'Toshkent viloyati',
  'Andijon',
  'Buxoro',
  'Farg‘ona',
  'Jizzax',
  'Namangan',
  'Navoiy',
  'Qashqadaryo',
  'Qoraqalpog‘iston',
  'Samarqand',
  'Sirdaryo',
  'Surxondaryo',
  'Xorazm',
];

export const ROLE_LABEL: Record<Role, string> = { operator: 'Operator', rop: 'ROP', admin: 'Admin', logistics: 'Logistika' };

export const EVENT_LABEL: Record<string, string> = {
  created: 'Lid keldi',
  repeat: 'Qayta ariza qoldirdi',
  stage: 'Etap o‘zgardi',
  order_canceled: 'Buyurtma bekor qilindi',
  assigned: 'Mas’ul o‘zgardi',
  note: 'Izoh',
  edited: 'Ma’lumot o‘zgardi',
  phone_viewed: 'Telefon raqami ochildi',
  task_created: 'Vazifa',
  task_done: 'Vazifa bajarildi',
  order: 'Buyurtma tasdiqlandi',
};

/** Reference price table for the operator (docs/loyiha.md 4.6). Not enforced: the sum is typed by hand. */
export const PRICE_HINT: [qty: string, total: number][] = [
  ['1 dona', 400000],
  ['4 dona', 950000],
  ['5 dona', 1150000],
  ['6+ dona', 225000],
];
