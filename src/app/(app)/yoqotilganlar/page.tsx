import Link from 'next/link';
import { Card, PageHeader, cx } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { LOST_LABEL, type LostKind } from '@/lib/labels';
import { PoolTable, type PoolLead } from './pool-table';

export const metadata = { title: 'Yo‘qotilganlar' };

const PERIODS = [
  { id: '7', label: '7 kun' },
  { id: '30', label: '30 kun' },
  { id: '90', label: '90 kun' },
  { id: 'hammasi', label: 'Hammasi' },
] as const;

/** S22 lost leads pool (AC-142): manager — own room, admin — chosen room. Operators never see it. */
export default async function LostPoolPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe(['manager', 'admin']);
  const sp = await searchParams;
  const period = PERIODS.some((p) => p.id === sp.davr) ? (sp.davr as string) : '30';
  const reason = sp.sabab ?? '';
  const data = await db(me, async (tx) => {
    const rooms = me.role === 'admin' ? await tx.q<{ id: string; name: string }>('select id, name from public.rooms where is_active order by name') : [];
    const room = me.role === 'manager' ? me.room_id : (rooms.find((r) => r.id === sp.xona)?.id ?? rooms[0]?.id ?? null);
    const base = `v.stage = 'lost' and v.room_id = $1 and ($2::int is null or coalesce(v.closed_at, v.created_at) >= now() - make_interval(days => $2::int))`;
    const params = [room, period === 'hammasi' ? null : Number(period)];
    // Reason chips: counts over the period, from the same view as the table.
    const reasons = await tx.q<{ key: string; kind: LostKind; name: string | null; n: number }>(
      `select coalesce(v.refuse_reason_id::text, v.lost_kind::text) as key, v.lost_kind::text as kind, v.refuse_reason_name as name, count(*)::int as n
       from public.v_leads v where ${base} group by 1, 2, 3 order by n desc`,
      params,
    );
    const leads = await tx.q<PoolLead>(
      `select v.id, v.full_name, v.phone_masked, v.lost_kind, v.refuse_reason_name, v.lost_note, v.assignee_name, v.closed_at, v.source_name
       from public.v_leads v
       where ${base} and ($3::text = '' or coalesce(v.refuse_reason_id::text, v.lost_kind::text) = $3::text)
       order by v.closed_at desc nulls last limit 300`,
      [...params, reason],
    );
    const operators = room
      ? await tx.q<{ id: string; full_name: string; working: boolean }>(
          `select id, full_name, work_status = 'working' as working from public.profiles
           where role = 'operator' and is_active and room_id = $1 order by work_status, full_name`,
          [room],
        )
      : [];
    return { rooms, room, reasons, leads, operators };
  });
  const total = data.reasons.reduce((a, r) => a + r.n, 0);
  const href = (p: Record<string, string>) => {
    const q = new URLSearchParams({ davr: period, sabab: reason, ...(me.role === 'admin' && data.room ? { xona: data.room } : {}), ...p });
    for (const [k, v] of [...q.entries()]) if (!v) q.delete(k);
    return `/yoqotilganlar?${q.toString()}`;
  };
  const chip = (on: boolean) => cx('rounded-full px-3 py-1 text-[13px] font-semibold', on ? 'bg-primary text-white' : 'bg-muted text-subtle hover:text-fg');

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Yo‘qotilganlar hovuzi" subtitle="Yo‘qotilgan lidlarni ko‘rib, qayta ishlash uchun operatorga bering. Lid “Ko‘tarmadi”ga qayta ochiladi." />
      <Card className="flex flex-col gap-3 p-4">
        {me.role === 'admin' && (
          <nav aria-label="Xona" className="flex flex-wrap gap-1.5">
            {data.rooms.map((r) => (
              <Link key={r.id} href={href({ xona: r.id })} className={chip(r.id === data.room)}>
                {r.name}
              </Link>
            ))}
          </nav>
        )}
        <nav aria-label="Davr" className="flex flex-wrap gap-1.5">
          {PERIODS.map((p) => (
            <Link key={p.id} href={href({ davr: p.id })} className={chip(p.id === period)}>
              {p.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Sabab" className="flex flex-wrap gap-1.5" data-testid="pool-reasons">
          <Link href={href({ sabab: '' })} className={chip(!reason)}>
            Barcha sabablar · {total}
          </Link>
          {data.reasons.map((r) => (
            <Link key={r.key} href={href({ sabab: r.key })} className={chip(reason === r.key)}>
              {r.kind === 'refused' ? (r.name ?? 'Sababsiz') : LOST_LABEL[r.kind]} · {r.n}
            </Link>
          ))}
        </nav>
      </Card>
      <PoolTable leads={data.leads} operators={data.operators} />
    </div>
  );
}
