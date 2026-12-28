import Link from 'next/link';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import { PageHeader, cx, segItem, segTrack } from '@/components/ui';
import { AdKpis, AdTable, type AdReport } from '@/features/ads/report';
import { SpendImportForm } from '@/features/ads/spend-import';
import { SpendForm } from '@/features/ads/spend-form';
import { SpendList, type SpendRow } from '@/features/ads/spend-list';
import { db, requireMe } from '@/lib/auth';
import { date, localDateISO } from '@/lib/format';
import { PERIODS, periodRange } from '@/lib/period';

export const metadata = { title: 'Reklama' };

/** B4.1 (docs/loyiha.md 17): ad spend by source and day, and the real price of a lead and of an order. */
export default async function AdsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe(['rop', 'admin']);
  /** The ROP reads, the admin writes. */
  const canWrite = me.role === 'admin';
  const r = periodRange(await searchParams);
  const { report, rows, sources } = await db(me, async (tx) => {
    const [[x], rows, sources] = await Promise.all([
      tx.q<{ r: AdReport }>('select public.ad_report($1, $2) as r', [r.from, r.to]),
      tx.q<SpendRow>(
        `select a.source_id, s.name as source_name, a.day::text as day, a.amount::float8 as amount, u.full_name as author
         from public.ad_spend a join public.sources s on s.id = a.source_id left join public.users u on u.id = a.updated_by
         where a.day between $1 and $2 order by a.day desc, s.name`,
        [r.from, r.to],
      ),
      tx.q<{ id: string; name: string }>(
        `select id, name from public.sources where is_active and public_key not like 'internal-%' order by created_at, name`,
      ),
    ]);
    return { report: x!.r, rows, sources };
  });
  return (
    <>
      <PageHeader title="Reklama" subtitle={`${date(r.from)} — ${date(r.to)}: pul qayerga ketdi va nima olib keldi`} />
      <div className="flex flex-wrap items-end gap-2">
        <div className={segTrack()} role="group" aria-label="Davr">
          {PERIODS.map(([k, l]) => (
            <Link
              key={k}
              href={`/reklama?davr=${k}`}
              aria-current={r.key === k ? 'page' : undefined}
              className={segItem(r.key === k)}
            >
              {l}
            </Link>
          ))}
        </div>
        <FilterForm className="flex flex-wrap items-end gap-2" action="/reklama">
          <DateField
            key={`dan-${r.from}`}
            name="dan"
            defaultValue={r.from}
            max={r.to}
            aria-label="Sanadan"
            className="w-44"
          />
          <DateField
            key={`gacha-${r.to}`}
            name="gacha"
            defaultValue={r.to}
            min={r.from}
            aria-label="Sanagacha"
            className="w-44"
          />
        </FilterForm>
      </div>
      <AdKpis r={report} />
      <AdTable r={report} />
      <div className={cx('grid gap-4 [&>*]:min-w-0', canWrite && 'lg:grid-cols-[380px_minmax(0,1fr)]')}>
        {canWrite && (
          <div className="flex flex-col gap-4 self-start [&>*]:min-w-0">
            <SpendForm sources={sources} today={localDateISO()} />
            <SpendImportForm />
          </div>
        )}
        <SpendList rows={rows} canWrite={canWrite} />
      </div>
    </>
  );
}
