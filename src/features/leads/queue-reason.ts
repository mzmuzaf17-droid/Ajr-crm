import { duration, when } from '@/lib/format';
import { STAGE_LABEL, TASK_LABEL } from '@/lib/labels';
import type { LeadRow } from './types';

/** Why this lead is next in the queue (spec 7.3): "Qayta qo‘ng‘iroq vaqti keldi · 15:00", "Yangi · 12 daq kutyapti". */
export function queueReason(l: LeadRow): string {
  if (l.next_task_at && new Date(l.next_task_at) <= new Date()) {
    return `${TASK_LABEL[l.next_task_kind ?? 'callback']} vaqti keldi · ${when(l.next_task_at)}`;
  }
  if (l.stage === 'new') return `Yangi · ${duration(l.waiting_minutes ?? 0)} kutyapti`;
  if (l.is_red) return 'Keyingi qadam yo‘q';
  return l.next_task_at
    ? `${TASK_LABEL[l.next_task_kind ?? 'callback']} · ${when(l.next_task_at)}`
    : STAGE_LABEL[l.stage];
}
