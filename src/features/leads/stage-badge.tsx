import { Badge } from '@/components/ui';
import { STAGE_LABEL, stageStyle, type Stage } from '@/lib/labels';

export function StageBadge({ stage }: { stage: Stage }) {
  const s = stageStyle(stage);
  return (
    <Badge style={{ background: s.bg, color: s.fg }}>
      <span aria-hidden className="size-1.5 rounded-full" style={{ background: s.dot }} />
      {STAGE_LABEL[stage]}
    </Badge>
  );
}
