import { Badge } from '@/components/ui';
import { LANE_LABEL, stageStyle, type Lane } from '@/lib/labels';

export function StageBadge({ stage }: { stage: Lane }) {
  const s = stageStyle(stage);
  return (
    <Badge style={{ background: s.bg, color: s.fg }}>
      <span aria-hidden className="size-1.5 rounded-full" style={{ background: s.dot }} />
      {LANE_LABEL[stage]}
    </Badge>
  );
}
