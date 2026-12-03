import { describe, expect, it } from 'vitest';
import { noteContinuations } from './note-groups';

const note = (clock: string, authorKey = 'ada', day = '3-dekabr') => ({
  type: 'note' as const,
  at: `2026-12-03T${clock}+05:00`,
  authorKey,
  day,
});

describe('customer note time groups', () => {
  it('shows one visible time for 18:01, 18:02 and 18:03', () => {
    expect(noteContinuations([note('18:01:00'), note('18:02:30'), note('18:03:59')])).toEqual([false, true, true]);
  });

  it('uses the first minute as the anchor, not a chain of recent messages', () => {
    expect(noteContinuations([note('18:01:10'), note('18:04:50'), note('18:05:00'), note('18:07:45')])).toEqual([
      false,
      true,
      false,
      true,
    ]);
  });

  it('starts new groups for another author, an event, unknown authors or a different day', () => {
    expect(
      noteContinuations([
        note('18:01:10'),
        note('18:01:15', 'bek'),
        { ...note('18:01:18', 'bek'), type: 'event' },
        note('18:01:20', 'bek'),
        note('18:01:24', ''),
        note('18:01:25', ''),
        note('23:59:00', 'bek'),
        { ...note('00:00:30', 'bek', '4-dekabr'), at: '2026-12-04T00:00:30+05:00' },
      ]),
    ).toEqual([false, false, false, false, false, false, false, false]);
  });
});
