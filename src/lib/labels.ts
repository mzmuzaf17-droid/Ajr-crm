/** Screen vocabulary (docs/loyiha.md 5). */
export type Stage = 'new' | 'no_answer' | 'talked' | 'thinking' | 'confirmed' | 'refused' | 'invalid';
export type LostReason =
  'expensive' | 'distrust' | 'not_needed' | 'bought_elsewhere' | 'other' | 'wrong_number' | 'duplicate';
export type TaskKind = 'call' | 'retry' | 'callback' | 'other';
export type SourceKind = 'manual' | 'website' | 'facebook' | 'instagram' | 'telegram' | 'other';
export type Role = 'operator' | 'admin';

export const STAGES: Stage[] = ['new', 'no_answer', 'talked', 'thinking', 'confirmed', 'refused', 'invalid'];
export const OPEN_STAGES: Stage[] = ['new', 'no_answer', 'talked', 'thinking'];
export const CLOSED_STAGES: Stage[] = ['confirmed', 'refused', 'invalid'];

export const STAGE_LABEL: Record<Stage, string> = {
  new: 'Yangi',
  no_answer: 'Ko‘tarmadi',
  talked: 'Gaplashdik',
  thinking: 'O‘ylab ko‘radi',
  confirmed: 'Buyurtma tasdiqlandi',
  refused: 'Rad etdi',
  invalid: 'Noto‘g‘ri raqam / Dubl',
};

const STAGE_VAR: Record<Stage, string> = {
  new: 'new',
  no_answer: 'na',
  talked: 'tk',
  thinking: 'cb',
  confirmed: 'ord',
  refused: 'lost',
  invalid: 'inv',
};

export function stageStyle(s: Stage): { dot: string; bg: string; fg: string } {
  const k = STAGE_VAR[s];
  return { dot: `var(--st-${k}-dot)`, bg: `var(--st-${k}-bg)`, fg: `var(--st-${k}-fg)` };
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
  retry: 'Ko‘tarmadi — qayta urinish',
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

export const ROLE_LABEL: Record<Role, string> = { operator: 'Operator', admin: 'Admin' };

export const EVENT_LABEL: Record<string, string> = {
  created: 'Lid keldi',
  repeat: 'Qayta ariza qoldirdi',
  stage: 'Etap o‘zgardi',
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
