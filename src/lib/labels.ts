/** Screen vocabulary (docs/loyiha.md 5). */
export type Stage =
  'new' | 'no_answer' | 'consulting' | 'callback' | 'almost' | 'confirmed' | 'success' | 'refused' | 'invalid';

/**
 * A stage the admin added (B2, code s_xxxxxx): open, works like "Qayta aloqa".
 * shortcut: such codes travel as Stage values without being in the union; widen the type if they need their own branches.
 */
export const isCustomStage = (s: string) => /^s_[a-z0-9]{6}$/.test(s);
export type LostReason =
  'expensive' | 'distrust' | 'not_needed' | 'bought_elsewhere' | 'other' | 'wrong_number' | 'duplicate';
export type TaskKind = 'call' | 'retry' | 'callback' | 'other';
export type SourceKind = 'manual' | 'website' | 'facebook' | 'instagram' | 'telegram' | 'other';
export type Role = 'operator' | 'rop' | 'admin' | 'logistics' | 'courier' | 'accountant';
/** Roles that work with leads (dashboard, leads, tasks, analytics). The rest work only with orders. */
export const SALES_ROLES: Role[] = ['operator', 'rop', 'admin'];
export const ALL_ROLES: Role[] = [...SALES_ROLES, 'logistics', 'courier', 'accountant'];
export const homeFor = (role: Role) => (SALES_ROLES.includes(role) ? '/' : '/buyurtmalar');

/** The 8 funnel stages (MVP plan). "invalid" (Spam) is only kept for old leads. */
export const STAGES: Stage[] = [
  'new',
  'no_answer',
  'consulting',
  'callback',
  'almost',
  'confirmed',
  'success',
  'refused',
];
export const OPEN_STAGES: Stage[] = ['new', 'no_answer', 'consulting', 'callback', 'almost'];
export const CLOSED_STAGES: Stage[] = ['confirmed', 'success', 'refused', 'invalid'];

/** Default names; the admin's names from funnel_stages replace them (syncRefData). */
export const STAGE_LABEL: Record<Stage, string> = {
  new: 'Yangi',
  no_answer: 'Aloqa o‘rnatilmadi',
  consulting: 'Qaror qabul qilmoqda',
  callback: 'Qayta aloqa',
  almost: 'Keyinroq oladi',
  confirmed: 'Buyurtma',
  success: 'Muvaffaqiyatli',
  refused: 'Rad etildi',
  invalid: 'Spam',
};

export type LossReason = { id: string; name: string; code: LostReason | null };
/** Active refusal reasons from the admin's list (loss_reasons), filled by syncRefData. */
export const LOSS_REASONS: LossReason[] = [];

/**
 * Puts the admin's stage names, stage order and refusal reasons into the shared constants above.
 * shortcut: module-level data, the same for every user; a rename shows on the next page load. Move to a context if names ever differ per user.
 */
export function syncRefData(d: {
  stages: { code: string; name: string; is_active: boolean }[];
  reasons: LossReason[];
}) {
  for (const s of d.stages) if (s.code in STAGE_LABEL || isCustomStage(s.code)) STAGE_LABEL[s.code as Stage] = s.name;
  // Added stages: active ones join the open stages before "Buyurtma" (rebuilt each time, so no duplicates).
  const custom = d.stages.filter((s) => s.is_active && isCustomStage(s.code)).map((s) => s.code as Stage);
  for (const s of custom) STAGE_HINT[s] = 'Admin qo‘shgan bosqich: vaqt bilan qayta qo‘ng‘iroq';
  for (const list of [STAGES, OPEN_STAGES]) {
    const base = list.filter((s) => !isCustomStage(s));
    const at = list === STAGES ? base.indexOf('confirmed') : base.length;
    list.splice(0, list.length, ...base.slice(0, at), ...custom, ...base.slice(at));
  }
  const order = d.stages.map((s) => s.code as Stage);
  if (STAGES.every((s) => order.includes(s))) STAGES.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  LOSS_REASONS.splice(0, LOSS_REASONS.length, ...d.reasons);
}

/** One-line meaning under each stage (stage picker). */
export const STAGE_HINT: Record<Stage, string> = {
  new: 'Hali qo‘ng‘iroq qilinmagan',
  no_answer: 'Avtomatik: +1 soat, +3 soat, ertaga',
  consulting: 'Oila yoki shifokor bilan',
  callback: 'Mijoz vaqt aytdi',
  almost: 'Oladi, sanasi keyinroq',
  confirmed: 'Buyurtma berildi',
  success: 'Buyurtma yetkazildi (logistika belgilaydi)',
  refused: 'Sababi bilan yopiladi',
  invalid: 'Noto‘g‘ri raqam yoki dubl',
};

/** Badge mark: funnel position, or ✓ ✕ ⊘ for closing stages. */
export const STAGE_MARK: Record<Stage, string> = {
  new: '1',
  no_answer: '2',
  consulting: '3',
  callback: '4',
  almost: '5',
  confirmed: '6',
  success: '✓',
  refused: '✕',
  invalid: '⊘',
};

const STAGE_VAR: Record<Stage, string> = {
  new: 'new',
  no_answer: 'na',
  consulting: 'cons',
  callback: 'cb',
  almost: 'alm',
  confirmed: 'ord',
  success: 'ok',
  refused: 'lost',
  invalid: 'inv',
};

export function stageStyle(s: Stage): { dot: string; bg: string; fg: string } {
  const k = STAGE_VAR[s] ?? 'cons';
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

/** Ready phrases for "Ichki izoh": one press puts the text in the box. */
export const NOTE_TEMPLATES = [
  'Qimmat dedi',
  'Oilasi bilan maslahatlashadi',
  'Shifokor bilan maslahatlashadi',
  'Ertaga qo‘ng‘iroq qilishni so‘radi',
  'Kechqurun qo‘ng‘iroq qilish kerak',
  'Narxini so‘radi, o‘ylab ko‘radi',
  'Telefoni o‘chiq',
  'Pul tushgach oladi',
];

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

export const ROLE_LABEL: Record<Role, string> = {
  operator: 'Operator',
  rop: 'ROP',
  admin: 'Admin',
  logistics: 'Logistika',
  courier: 'Kuryer',
  accountant: 'Buxgalter',
};

export const ORDER_STATUS_LABEL: Record<string, string> = {
  confirmed: 'Yangi',
  new: 'Yangi',
  approved: 'Tasdiqlandi',
  handed: 'Kuryerga topshirildi',
  success: 'Muvaffaqiyatli',
  refused: 'Rad etildi',
};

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
