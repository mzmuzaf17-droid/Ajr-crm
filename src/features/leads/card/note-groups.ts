type TimelinePoint = {
  type: 'note' | 'event';
  day: string;
  at: string;
  authorKey?: string;
};

const GROUP_MINUTES = 3;
const minute = (value: string) => Math.floor(Date.parse(value) / 60_000);

/** Group consecutive notes by the same author within three displayed minutes of the first. */
export function noteContinuations(items: readonly TimelinePoint[]): boolean[] {
  let first: TimelinePoint | null = null;
  return items.map((item) => {
    if (item.type !== 'note' || !item.authorKey) {
      first = null;
      return false;
    }
    if (first && item.authorKey === first.authorKey && item.day === first.day) {
      const elapsed = minute(item.at) - minute(first.at);
      if (elapsed >= 0 && elapsed <= GROUP_MINUTES) return true;
    }
    first = item;
    return false;
  });
}
