/**
 * Task types offered in the card composer. The database keeps a hand-made task as kind "other"
 * with a title, so the type becomes the start of the title.
 */
export const TASK_TYPES = [
  ['call', 'Qo‘ng‘iroq qilish'],
  ['message', 'Xabar yozish'],
  ['delivery', 'Yetkazishni tekshirish'],
  ['other', 'Boshqa'],
] as const;

export type TaskType = (typeof TASK_TYPES)[number][0];

const MAX = 200;

export function taskTitle(type: TaskType, text: string): { ok: true; title: string } | { ok: false; error: string } {
  const t = text.trim();
  if (type === 'other') return t ? { ok: true, title: t.slice(0, MAX) } : { ok: false, error: 'Vazifa matnini yozing' };
  const label = TASK_TYPES.find(([k]) => k === type)![1];
  return { ok: true, title: (t ? `${label} — ${t}` : label).slice(0, MAX) };
}
