/** What a stage asks before it is saved, as one row of answers under the stages (U31). */
import { fromLocal, localDateISO } from '@/lib/format';
import { INVALID_REASONS, REASON_LABEL, REFUSE_REASONS, type LostReason, type Stage } from '@/lib/labels';
import type { Action } from '../stage-rules';

export interface Answer {
  key: string;
  label: string;
  /** the next call */
  due?: string;
  reason?: LostReason;
  /** still needs a day (and a time), or a few words */
  more?: 'day' | 'time' | 'words';
}

export type When = '1h' | 'evening' | 'tomorrow' | '3days' | 'week' | 'day' | 'time';
const LABEL: Record<When, string> = {
  '1h': '1 soatdan keyin',
  evening: 'Bugun 18:00',
  tomorrow: 'Ertaga 10:00',
  '3days': '3 kundan keyin',
  week: '1 haftadan keyin',
  day: 'Boshqa kun',
  time: 'Boshqa vaqt',
};

/** Ready times (Asia/Tashkent). "Bugun 18:00" is left out when 18:00 is less than 15 minutes away. */
export function times(kinds: When[], now: Date = new Date()): Answer[] {
  const today = localDateISO(now);
  const at = (days: number) =>
    fromLocal(localDateISO(new Date(now.getTime() + days * 86400_000)), '10:00').toISOString();
  const evening = fromLocal(today, '18:00');
  return kinds.flatMap((k): Answer[] => {
    const base = { key: k, label: LABEL[k] };
    if (k === 'day' || k === 'time') return [{ ...base, more: k }];
    if (k === 'evening')
      return evening.getTime() > now.getTime() + 15 * 60_000 ? [{ ...base, due: evening.toISOString() }] : [];
    if (k === '1h') return [{ ...base, due: new Date(now.getTime() + 3600_000).toISOString() }];
    return [{ ...base, due: at(k === 'tomorrow' ? 1 : k === '3days' ? 3 : 7) }];
  });
}

export const NEXT_CALL: When[] = ['1h', 'evening', 'tomorrow', 'time'];
export const TASK_TIMES: When[] = ['evening', 'tomorrow', '3days', 'time'];

const reasons = (list: LostReason[]): Answer[] =>
  list.map((r) => ({
    key: r,
    label: REASON_LABEL[r],
    reason: r,
    ...(r === 'other' ? { more: 'words' as const } : {}),
  }));

export function askFor(stage: Action | Stage, now: Date = new Date()): { question: string; answers: Answer[] } | null {
  switch (stage) {
    case 'consulting':
      return {
        question: 'Qachon qo‘ng‘iroq qilasiz?',
        answers: times(['evening', 'tomorrow', '3days', 'time'], now),
      };
    case 'callback':
      return { question: 'Mijoz qaysi vaqtni aytdi?', answers: times(NEXT_CALL, now) };
    case 'almost':
      return {
        question: 'Mijoz qachon oladi?',
        answers: times(['tomorrow', '3days', 'week', 'day'], now).map((a) =>
          a.key === 'tomorrow' ? { ...a, label: 'Ertaga' } : a,
        ),
      };
    case 'refused':
      return { question: 'Nega olmadi?', answers: reasons(REFUSE_REASONS) };
    case 'invalid':
      return { question: 'Sababi?', answers: reasons(INVALID_REASONS) };
    default:
      return null;
  }
}

/** What change_stage needs for an answer. */
export const payloadOf = (a: Answer, words?: string): Record<string, unknown> => ({
  ...(a.due ? { due_at: a.due } : {}),
  ...(a.reason ? { reason: a.reason } : {}),
  ...(words ? { note: words } : {}),
});
