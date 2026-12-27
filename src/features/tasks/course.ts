/** B2.4 (docs/loyiha.md 17): what the customer said 3 days after the delivery. Rules: save_course_result(). */
export type CourseStep = 'result' | 'resale';
export type CourseResult = 'helped' | 'not_yet' | 'complaint';
export type CourseAnswer = CourseResult | 'no_answer';

export const RESULT_LABEL: Record<CourseResult, string> = {
  helped: 'Foyda bor',
  not_yet: 'Hali bilinmadi',
  complaint: 'Shikoyat bor',
};
export const ANSWERS: { key: CourseAnswer; label: string; dot: string }[] = [
  { key: 'helped', label: RESULT_LABEL.helped, dot: 'var(--success)' },
  { key: 'not_yet', label: RESULT_LABEL.not_yet, dot: 'var(--warning)' },
  { key: 'complaint', label: RESULT_LABEL.complaint, dot: 'var(--destructive)' },
  { key: 'no_answer', label: 'Ko‘tarmadi', dot: 'var(--muted-foreground)' },
];
export const NOTE_MAX = 500;

/** The line shown after saving. */
export function savedText(answer: CourseAnswer, r: { next_due_at?: string; to_rop?: boolean } | undefined): string {
  if (answer === 'no_answer')
    return r?.next_due_at ? 'Ertaga soat 10:00 da yana qo‘ng‘iroq qilasiz' : '3 marta ko‘tarmadi, vazifa yopildi';
  if (answer === 'complaint' && r?.to_rop) return 'Shikoyat yozildi, ROPga vazifa tushdi';
  return `Yozildi: ${RESULT_LABEL[answer].toLowerCase()}`;
}
