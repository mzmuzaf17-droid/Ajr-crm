import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';

export function StageChip({ stage, lostLabel }: { stage: Stage; lostLabel?: string | null }) {
  const st = stageStyle(stage);
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap" style={{ background: st.bg, color: st.fg }}>
      <span className="size-1.5 rounded-full" style={{ background: st.dot }} aria-hidden="true" />
      {STAGE_LABEL[stage]}
      {lostLabel ? ` · ${lostLabel}` : ''}
    </span>
  );
}
