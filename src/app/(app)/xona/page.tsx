import Link from 'next/link';
import { Card, CardTitle, Kpi, Notice, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { money, number, pct } from '@/lib/format';
import type { Distribution } from '@/features/room/actions';
import { DistributionCard } from './distribution';
import { RoomClient, type OperatorRow } from './room-client';

export const metadata = { title: 'Xona' };

interface PlanStatus {
  plan: number;
  sold: number;
  sold_today: number;
  remaining: number;
  days_left: number;
  today_needed: number;
  progress: number | null;
  orders: number;
}

export default async function RoomPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['rop', 'admin']);
  const sp = await searchParams;
  const data = await db(me, async (tx) => {
    const rooms = await tx.q<{ id: string; name: string; workdays: number[] }>(
      'select id, name, workdays from public.rooms where is_active order by name',
    );
    const room = rooms.find((r) => r.id === sp.xona) ?? rooms.find((r) => r.id === me.room_id) ?? rooms[0];
    if (!room) return null;
    const [ops, [un], [dist]] = await Promise.all([
      tx.q<{ id: string; full_name: string; ps: PlanStatus; next_plan: number; open_leads: number; overdue: number }>(
        `select u.id, u.full_name, public.plan_status(u.id) as ps,
           coalesce((select amount from public.plans p where p.user_id = u.id
             and p.month = (date_trunc('month', now() at time zone 'Asia/Tashkent') + interval '1 month')::date), 0) as next_plan,
           (select count(*)::int from public.v_leads l where l.owner_id = u.id and l.is_open) as open_leads,
           (select count(*)::int from public.v_tasks t where t.assignee_id = u.id and t.bucket = 'overdue') as overdue
         from public.users u where u.room_id = $1 and u.role = 'operator' and u.is_active order by u.full_name`,
        [room.id],
      ),
      tx.q<{ n: number }>(
        `select count(*)::int as n from public.v_leads where room_id = $1 and owner_id is null and is_open`,
        [room.id],
      ),
      tx.q<{ r: Distribution }>('select public.lead_distribution($1) as r', [room.id]),
    ]);
    return { rooms, room, ops, unassigned: un!.n, distribution: dist!.r };
  });

  if (!data) {
    return (
      <>
        <PageHeader title="Xona" />
        <Notice tone="warn">Faol xona yo‘q. Admin “Sozlamalar”da xona qo‘shadi.</Notice>
      </>
    );
  }
  const { rooms, room, ops, unassigned, distribution } = data;
  const sum = ops.reduce(
    (a, o) => ({
      plan: a.plan + o.ps.plan,
      sold: a.sold + o.ps.sold,
      today: a.today + o.ps.today_needed,
      soldToday: a.soldToday + o.ps.sold_today,
    }),
    { plan: 0, sold: 0, today: 0, soldToday: 0 },
  );
  const rows: OperatorRow[] = ops.map((o) => ({
    id: o.id,
    name: o.full_name,
    plan: o.ps.plan,
    nextPlan: o.next_plan,
    sold: o.ps.sold,
    soldToday: o.ps.sold_today,
    todayNeeded: o.ps.today_needed,
    progress: o.ps.progress,
    openLeads: o.open_leads,
    overdue: o.overdue,
    orders: o.ps.orders,
    remaining: o.ps.remaining,
  }));
  const daysLeft = ops[0]?.ps.days_left ?? null;
  const orders = ops.reduce((n, o) => n + o.ps.orders, 0);

  return (
    <>
      <PageHeader
        title={`Xona: ${room.name}`}
        subtitle="Operatorlar rejasi, bugungi natija va lid taqsimoti"
        actions={
          me.role === 'admin' && rooms.length > 1 ? (
            <nav aria-label="Xonalar" className="flex flex-wrap gap-1">
              {rooms.map((r) => (
                <Link
                  key={r.id}
                  href={`/xona?xona=${r.id}`}
                  aria-current={r.id === room.id ? 'page' : undefined}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${r.id === room.id ? 'bg-primary text-primary-fg' : 'border border-line hover:bg-muted'}`}
                >
                  {r.name}
                </Link>
              ))}
            </nav>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Xona rejasi (oy)"
          value={money(sum.plan)}
          hint={`Sotildi: ${money(sum.sold)} · ${pct(sum.sold, sum.plan)}`}
        />
        <Kpi
          label="Bugun kerak (jami)"
          value={money(sum.today)}
          hint={`Bugun sotildi: ${money(sum.soldToday)}${daysLeft != null ? ` · ${daysLeft} ish kuni qoldi` : ''}`}
        />
        <Kpi label="Operatorlar" value={number(ops.length)} hint={`Shu oy zakazlar: ${number(orders)} ta`} />
        <Kpi
          label="Biriktirilmagan lidlar"
          value={number(unassigned)}
          tone={unassigned ? 'danger' : undefined}
          hint={
            unassigned ? (
              <Link href="/lidlar?view=list&masul=none" className="font-semibold text-primary hover:underline">
                Taqsimlash →
              </Link>
            ) : (
              'Hammasi taqsimlangan'
            )
          }
        />
      </div>

      <DistributionCard key={`dist-${room.id}`} roomId={room.id} data={distribution} />

      <Card>
        <CardTitle>Operatorlar va reja</CardTitle>
        <RoomClient key={room.id} roomId={room.id} workdays={room.workdays} rows={rows} />
      </Card>
    </>
  );
}
