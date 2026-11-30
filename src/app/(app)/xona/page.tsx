import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui';
import type { LeadRow } from '@/features/leads/types';
import { db, requireMe } from '@/lib/auth';
import { money, pct, time, when } from '@/lib/format';
import { SHIFT_LABEL } from '@/lib/labels';
import {
  AttentionList,
  AssignPanel,
  LeadCost,
  OperatorLeft,
  PendingOrders,
  type Attention,
  type Operator,
  type Unassigned,
} from './room-client';

export const metadata = { title: 'Xona' };

export default async function RoomPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['manager', 'admin']);
  const sp = await searchParams;
  const data = await db(me, async (tx) => {
    const rooms = await tx.q<{ id: string; name: string; lead_cost: number }>(
      'select id, name, lead_cost from public.rooms where is_active order by name',
    );
    const roomId =
      me.role === 'manager' ? me.room_id : (rooms.find((r) => r.id === sp.xona)?.id ?? rooms[0]?.id ?? null);
    const room = rooms.find((r) => r.id === roomId) ?? null;
    if (!room) return null;
    const [kpi] = await tx.q<{
      today: number;
      unassigned: number;
      red: number;
      pending: number;
      sum_today: number;
      orders_today: number;
    }>(
      `select
         count(*) filter (where (created_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date)::int as today,
         count(*) filter (where assigned_to is null and stage = 'new')::int as unassigned,
         count(*) filter (where is_red)::int as red,
         count(*) filter (where order_review = 'pending')::int as pending,
         coalesce(sum(order_total) filter (where order_review = 'confirmed'
           and (reviewed_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date), 0)::bigint as sum_today,
         count(*) filter (where order_review = 'confirmed'
           and (reviewed_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date)::int as orders_today
       from public.v_leads where room_id = $1`,
      [room.id],
    );
    const unassigned = await tx.q<Unassigned>(
      `select v.id, v.full_name, v.phone_masked, v.source_name, v.product_interest, v.created_at, v.is_returning,
              floor(extract(epoch from now() - v.created_at) / 60)::int as waiting,
              prev.cnt as prev_count, prev.last_at as prev_at, prev.last_owner as prev_owner, prev.last_stage as prev_stage,
              prev.last_lost as prev_lost, prev.last_total as prev_total, prev.last_reason as prev_reason
       from public.v_leads v
       left join lateral (
         select count(*)::int as cnt, (array_agg(o.created_at order by o.created_at desc))[1] as last_at,
                (array_agg(o.assignee_name order by o.created_at desc))[1] as last_owner,
                (array_agg(o.stage::text order by o.created_at desc))[1] as last_stage,
                (array_agg(o.lost_kind::text order by o.created_at desc))[1] as last_lost,
                (array_agg(o.order_total order by o.created_at desc))[1] as last_total,
                (array_agg(o.refuse_reason_name order by o.created_at desc))[1] as last_reason
         from public.v_leads o where o.customer_id = v.customer_id and o.id <> v.id
       ) prev on v.is_returning
       where v.room_id = $1 and v.assigned_to is null and v.stage = 'new'
       order by v.created_at limit 300`,
      [room.id],
    );
    const operators = await tx.q<Operator>(
      `select s.*, b.lead_count as b_count, b.created_at as b_at, b.open_count as b_open, b.ordered_count as b_ordered,
              b.ordered_pct as b_pct, b.confirmed_sum as b_sum, b.cost as b_cost
       from public.v_operator_stats s
       left join lateral (select * from public.v_batch_stats bs where bs.operator_id = s.operator_id order by bs.created_at desc limit 1) b on true
       where s.room_id = $1 and s.is_active order by s.work_status, s.full_name`,
      [room.id],
    );
    const pending = await tx.q<LeadRow>(
      `select * from public.v_leads where room_id = $1 and order_review = 'pending' order by closed_at`,
      [room.id],
    );
    const attention = await tx.q<Attention>(
      `select v.id, v.full_name, v.phone_masked, v.assignee_name, v.assigned_to, v.stage,
              case when v.next_task_kind = 'callback' and v.next_task_at < now() - interval '3 days' then 'overdue'
                   when v.is_red then 'red' else 'waiting' end as reason,
              v.next_task_at, floor(extract(epoch from now() - v.created_at) / 60)::int as waiting
       from public.v_leads v
       where v.room_id = $1 and v.is_open and (
         (v.next_task_kind = 'callback' and v.next_task_at < now() - interval '3 days')
         or v.is_red
         or (v.assigned_to is null and v.created_at < now() - interval '30 minutes'))
       order by 7, v.created_at limit 100`,
      [room.id],
    );
    // S21: today's arrival and this month's plan per operator (AC-131, AC-133).
    const attendance = await tx.q<{ profile_id: string; arrived_at: Date; late_minutes: number; is_late: boolean }>(
      `select profile_id, arrived_at, late_minutes, is_late from public.v_attendance
       where room_id = $1 and day = (now() at time zone 'Asia/Tashkent')::date`,
      [room.id],
    );
    const plans = await tx.q<{ operator_id: string; orders_target: number; orders_done: number; pace_low: boolean }>(
      'select operator_id, orders_target, orders_done, pace_low from public.v_plan_progress where room_id = $1',
      [room.id],
    );
    return { rooms, room, kpi: kpi!, unassigned, operators, pending, attention, attendance, plans };
  });
  if (!data) return <p>Xona topilmadi.</p>;
  const { room, kpi } = data;
  const working = data.operators.filter((o) => o.work_status === 'working');

  return (
    <div className="flex flex-col gap-5">
      <AutoRefresh seconds={8} />
      <PageHeader
        title={room.name}
        subtitle="Ish boshqaruvchi paneli · jonli yangilanadi"
        actions={
          <>
            {me.role === 'admin' && data.rooms.length > 1 && (
              <div className="flex gap-1">
                {data.rooms.map((r) => (
                  <Link
                    key={r.id}
                    href={`/xona?xona=${r.id}`}
                    className={`rounded-full px-3 py-1 text-sm font-semibold ${r.id === room.id ? 'bg-primary text-white' : 'bg-muted text-subtle'}`}
                  >
                    {r.name}
                  </Link>
                ))}
              </div>
            )}
            <LeadCost roomId={room.id} cost={room.lead_cost} />
          </>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="Bugun kelgan lidlar" value={kpi.today} />
        <Kpi label="Taqsimlanmagan" value={kpi.unassigned} tone={kpi.unassigned > 0 ? 'danger' : undefined} />
        <Kpi label="Qizil lidlar" value={kpi.red} tone={kpi.red > 0 ? 'danger' : undefined} />
        <Kpi label="Tasdiq kutayotgan" value={kpi.pending} />
        <Kpi
          tone="dark"
          label="Bugun tasdiqlangan summa"
          value={money(kpi.sum_today)}
          hint={<span className="text-sidebar-fg">{kpi.orders_today} ta buyurtma</span>}
        />
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(380px,2fr)_3fr]">
        <div className="flex flex-col gap-4">
          <AssignPanel
            leads={data.unassigned}
            operators={working.map((o) => ({ id: o.operator_id, name: o.full_name }))}
          />
          <PendingOrders leads={data.pending} />
        </div>
        <div className="flex flex-col gap-4">
          <Card>
            <CardTitle
              action={
                <OperatorLeft
                  operators={data.operators.map((o) => ({
                    id: o.operator_id,
                    name: o.full_name,
                    working: o.work_status === 'working',
                  }))}
                />
              }
            >
              Operatorlar
            </CardTitle>
            <div className="grid gap-3 px-5 pb-5 md:grid-cols-2">
              {data.operators.map((o) => (
                <div key={o.operator_id} className="flex flex-col gap-1.5 rounded-2xl border border-line p-4">
                  <div className="flex items-center gap-2">
                    <span
                      className={`size-2.5 rounded-full ${o.work_status === 'working' ? 'bg-[#16A34A]' : 'bg-[#94A3B8]'}`}
                      aria-hidden="true"
                    />
                    <b>{o.full_name}</b>
                    <span className="ml-auto text-xs text-subtle">
                      {o.work_status === 'working' ? 'Ishda' : 'Kun yopildi'}
                    </span>
                  </div>
                  <span className="text-xs text-subtle">{o.shift ? SHIFT_LABEL[o.shift] : ''}</span>
                  {(() => {
                    const a = data.attendance.find((x) => x.profile_id === o.operator_id);
                    const pl = data.plans.find((x) => x.operator_id === o.operator_id);
                    return (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm" data-testid="attendance">
                        {a ? (
                          <span className={a.is_late ? 'font-semibold text-danger' : ''}>
                            Keldi {time(a.arrived_at)}
                            {a.is_late ? ` · kechikdi ${a.late_minutes} daq` : ''}
                          </span>
                        ) : (
                          <span className="text-subtle">Bugun kelmagan</span>
                        )}
                        {pl && (
                          <span className={pl.pace_low ? 'text-[#B45309]' : ''}>
                            Reja: {pl.orders_done} / {pl.orders_target}
                            {pl.pace_low ? ' · sur’at past' : ''}
                          </span>
                        )}
                      </div>
                    );
                  })()}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    <span>
                      Faol: <b>{o.active_leads}</b>
                    </span>
                    {o.red_leads > 0 && (
                      <span className="text-danger">
                        Qizil: <b>{o.red_leads}</b>
                      </span>
                    )}
                    <span>
                      Tasdiq kutmoqda: <b>{o.pending_orders}</b>
                    </span>
                  </div>
                  <div className="text-sm">
                    Summa: bugun <b>{money(o.sum_today)}</b> · oy <b>{money(o.sum_month)}</b>
                  </div>
                  <div className="text-sm text-subtle">
                    Buyurtma: bugun {o.orders_today} · oy {o.orders_month}
                  </div>
                  {o.b_count ? (
                    <div className="mt-1 rounded-xl bg-muted p-3 text-sm">
                      <div className="mb-1 flex justify-between font-semibold">
                        <span>Oxirgi partiya</span>
                        <span>
                          {o.b_count} lid · {when(o.b_at!)}
                        </span>
                      </div>
                      <div className="mb-1.5 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                        <div
                          className="h-full bg-primary"
                          style={{
                            width: `${o.b_count ? Math.round((100 * (o.b_count - (o.b_open ?? 0))) / o.b_count) : 0}%`,
                          }}
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-x-3 text-xs">
                        <span>Ochiq: {o.b_open}</span>
                        <span>
                          Buyurtma: {o.b_ordered} ({pct(o.b_ordered ?? 0, o.b_count)})
                        </span>
                        <span>Summa: {money(o.b_sum)}</span>
                        <span>Xarajat: {money(o.b_cost)}</span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-subtle">Hali partiya yo‘q</p>
                  )}
                </div>
              ))}
            </div>
          </Card>
          <AttentionList
            items={data.attention}
            operators={working.map((o) => ({ id: o.operator_id, name: o.full_name }))}
          />
        </div>
      </div>
      <p className="text-xs text-subtle">30 daqiqadan ko‘p kutayotgan taqsimlanmagan lid qizil. Summa faqat tasdiqlangan buyurtmalardan.</p>
    </div>
  );
}
