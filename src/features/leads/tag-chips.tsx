import type { LeadTag } from './types';

/** Lead tags (S18): a colour dot and the name; at most `max`, then "+N". */
export function TagChips({ tags, max = 3, tone = 'light' }: { tags: LeadTag[]; max?: number; tone?: 'light' | 'dark' }) {
  if (tags.length === 0) return null;
  const shown = tags.slice(0, max);
  const rest = tags.length - shown.length;
  const chip =
    tone === 'dark'
      ? 'inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[11.5px] font-semibold text-white'
      : 'inline-flex items-center gap-1 rounded-full border border-line bg-card px-2 py-0.5 text-[11.5px] font-semibold text-fg';
  return (
    <span className="flex flex-wrap gap-1" aria-label={`Teglar: ${tags.map((t) => t.name).join(', ')}`}>
      {shown.map((t) => (
        <span key={t.id} className={chip}>
          <span className="size-2 rounded-full" style={{ background: t.color }} aria-hidden="true" />
          {t.name}
        </span>
      ))}
      {rest > 0 && <span className={chip}>+{rest}</span>}
    </span>
  );
}
