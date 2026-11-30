'use client';
import { Undo2 } from 'lucide-react';
import { STAGE_LABEL, type Stage } from '@/lib/labels';
import { useNow } from '@/lib/use-now';
import { undoStageChange } from '../actions';
import { useCard } from './lead-card';

const STAGE_KINDS = new Set(['stage_changed', 'stage_undone', 'reopened', 'order_rejected']);

/** "↩ Qaytarish" for 30 s after my own stage change (S22, AC-141). The database has the final say. */
export function UndoBar() {
  const { data, act, pending } = useCard();
  const now = useNow(1000);
  const last = [...data.timeline].reverse().find((t) => t.type === 'event' && STAGE_KINDS.has(t.kind));
  if (!last || last.kind !== 'stage_changed' || last.actor_id !== data.me.id || last.data.to === 'ordered') return null;
  const left = 30 - Math.floor((now - new Date(last.created_at).getTime()) / 1000);
  if (left <= 0 || left > 30) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl bg-sidebar px-4 py-3 text-sm text-white shadow-2xl"
      data-testid="undo-bar"
    >
      <span>«{STAGE_LABEL[String(last.data.to) as Stage]}» etapiga o‘tkazildi</span>
      <button
        type="button"
        disabled={pending}
        onClick={() => act(() => undoStageChange(data.lead.id))}
        className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 font-semibold hover:bg-white/25"
      >
        <Undo2 size={15} aria-hidden="true" /> Qaytarish · {left}
      </button>
    </div>
  );
}
