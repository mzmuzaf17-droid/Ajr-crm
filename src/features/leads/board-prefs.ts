import { local } from '@/lib/format';
import { STAGES, type Stage } from '@/lib/labels';

/** Cookie with the folded kanban columns (read on the server, so the first paint has no jump). */
export const COLLAPSED_COOKIE = 'ajr_kanban_folded';

export function parseCollapsed(value: string | undefined): Stage[] {
  const want = new Set((value ?? '').split(','));
  return STAGES.filter((s) => want.has(s));
}

/** Card colour by the next task: red — time passed, amber — later today (Tashkent day). */
export function dueTone(due: string | null, now: number): 'overdue' | 'today' | null {
  if (!due) return null;
  const t = new Date(due).getTime();
  if (t < now) return 'overdue';
  const a = local(new Date(t));
  const b = local(new Date(now));
  return a.y === b.y && a.m === b.m && a.d === b.d ? 'today' : null;
}

/** Browser only: remembers the folded columns for the next page load. */
export function saveCollapsed(stages: Stage[]): void {
  document.cookie = `${COLLAPSED_COOKIE}=${stages.join(',')}; path=/; max-age=31536000; samesite=lax`;
}
