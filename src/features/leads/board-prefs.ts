import { STAGES, type Stage } from '@/lib/labels';

/** Cookie with the folded kanban columns (read on the server, so the first paint has no jump). */
export const COLLAPSED_COOKIE = 'ajr_kanban_folded';

export function parseCollapsed(value: string | undefined): Stage[] {
  const want = new Set((value ?? '').split(','));
  return STAGES.filter((s) => want.has(s));
}

/** Browser only: remembers the folded columns for the next page load. */
export function saveCollapsed(stages: Stage[]): void {
  document.cookie = `${COLLAPSED_COOKIE}=${stages.join(',')}; path=/; max-age=31536000; samesite=lax`;
}
