import Link from 'next/link';
import { cx } from '@/components/ui';
import { filterQuery, type LeadFilter } from './filters';

const STATES: { id: NonNullable<LeadFilter['state']>; label: string }[] = [
  { id: 'vazifasiz', label: 'Vazifasiz' },
  { id: 'kechikkan', label: 'Vazifasi kechikkan' },
];
const PERIODS: { id: NonNullable<LeadFilter['period']>; label: string }[] = [
  { id: 'bugun', label: 'Bugun' },
  { id: 'kecha', label: 'Kecha' },
  { id: '7', label: '7 kun' },
  { id: '30', label: '30 kun' },
];

/** One-click presets (S19, AC-113): each chip toggles itself and keeps the rest of the filter. */
export function PresetChips({ path, filter, extra = {} }: { path: string; filter: LeadFilter; extra?: Record<string, string> }) {
  const link = (f: LeadFilter) => `${path}?${filterQuery(f, extra)}`;
  const chip = (on: boolean) =>
    cx('rounded-full px-3 py-1 text-[13px] font-semibold', on ? 'bg-primary text-white' : 'bg-muted text-subtle hover:text-fg');
  return (
    <nav aria-label="Tayyor filtrlar" className="flex flex-wrap items-center gap-1.5">
      {STATES.map((s) => (
        <Link
          key={s.id}
          href={link({ ...filter, state: filter.state === s.id ? null : s.id })}
          aria-pressed={filter.state === s.id}
          className={chip(filter.state === s.id)}
        >
          {s.label}
        </Link>
      ))}
      <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />
      {PERIODS.map((p) => (
        <Link
          key={p.id}
          href={link({ ...filter, period: filter.period === p.id ? null : p.id, from: null, to: null })}
          aria-pressed={filter.period === p.id}
          className={chip(filter.period === p.id)}
        >
          {p.label}
        </Link>
      ))}
    </nav>
  );
}
