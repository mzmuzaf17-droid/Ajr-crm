import Link from 'next/link';
import { Card, CardTitle, Kpi, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { date, money, pct } from '@/lib/format';

export const metadata = { title: 'Hisobot' };

type M = {
  day: string;
  room_id: string | null;
  leads_total: number;
  m1_avg_minutes: number | null;
  m1_p90_minutes: number | null;
  m2_lost: number;
  m3_talked: number;
  m3_pct: number;
  m4_orders: number;
  m4_sum: number;
  m4_pending: number;
  m6_returning: number;
  m6_total: number;
};

export default async function ReportPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireMe(['manager', 'director', 'admin']);
  const sp = await searchParams;
  const days = [7, 14, 30].includes(Number(sp.kun)) ? Number(sp.kun) : 14;
  const data = await db(me, async (tx) => {
    const rooms = await tx.q<{ id: string; name: string }>('select id, name from public.rooms order by name');
    const room = me.role === 'manager' ? me.room_id : (rooms.find((r) => r.id === sp.xona)?.id ?? null);
    const rows = await tx.q<M>(
      `select day::text, room_id, leads_total, m1_avg_minutes, m1_p90_minutes, m2_lost, m3_talked, m3_pct, m4_orders, m4_sum, m4_pending, m6_returning, m6_total
       from public.v_daily_metrics
       where day > (now() at time zone 'Asia/Tashkent')::date - $1::int and ($2::uuid is null or room_id = $2::uuid)
       order by day desc, room_id`,
      [days, room],
    );
    const ops = await tx.q<{ full_name: string; room_id: string; orders_month: number; sum_month: number; active_leads: number; attempts_today: number; hours: number; late_month: number }>(
      `select s.full_name, s.room_id, s.orders_month, s.sum_month, s.active_leads, s.attempts_today,
              (select count(*) from public.v_attendance a where a.profile_id = s.operator_id and a.is_late
                 and date_trunc('month', a.day) = date_trunc('month', now() at time zone 'Asia/Tashkent'))::int as late_month,
              coalesce((select round(sum(extract(epoch from coalesce(w.ended_at, now()) - w.started_at)) / 3600.0, 1)
                        from public.work_sessions w where w.profile_id = s.operator_id
                        and (w.started_at at time zone 'Asia/Tashkent')::date = (now() at time zone 'Asia/Tashkent')::date), 0) as hours
       from public.v_operator_stats s where ($1::uuid is null or s.room_id = $1::uuid) and s.is_active order by s.sum_month desc`,
      [room],
    );
    return { rooms, room, rows, ops };
  });
  const sum = (k: keyof M) => data.rows.reduce((s, r) => s + Number(r[k] ?? 0), 0);
  const roomName = (id: string | null) => data.rooms.find((r) => r.id === id)?.name ?? 'xonasiz';

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Kunlik hisobot"
        subtitle={`Oxirgi ${days} kun · ${data.room ? roomName(data.room) : 'hamma xonalar'} · har bir raqam bitta ko‘rinishdan (v_daily_metrics)`}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            <Link href="/hisobot/analitika" className="mr-2 text-sm font-semibold text-primary-strong hover:underline">
              Analitika →
            </Link>
            {[7, 14, 30].map((d) => (
              <Link key={d} href={`/hisobot?kun=${d}${data.room && me.role !== 'manager' ? `&xona=${data.room}` : ''}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${d === days ? 'bg-primary text-white' : 'bg-muted text-subtle'}`}>
                {d} kun
              </Link>
            ))}
            {me.role !== 'manager' &&
              [{ id: '', name: 'Hammasi' }, ...data.rooms].map((r) => (
                <Link key={r.id} href={`/hisobot?kun=${days}${r.id ? `&xona=${r.id}` : ''}`} className={`rounded-full px-3 py-1 text-sm font-semibold ${(data.room ?? '') === r.id ? 'bg-sidebar text-white' : 'bg-muted text-subtle'}`}>
                  {r.name}
                </Link>
              ))}
          </div>
        }
      />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        <Kpi label="Lidlar" value={sum('leads_total')} />
        <Kpi label="M1 · Lidgacha tezlik (o‘rtacha)" value={data.rows[0]?.m1_avg_minutes != null ? `${data.rows[0].m1_avg_minutes} daq` : '—'} hint="oxirgi kun" />
        <Kpi label="M2 · Yo‘qolgan lidlar" value={sum('m2_lost')} tone={sum('m2_lost') > 0 ? 'danger' : undefined} hint="24 soatda urinishsiz" />
        <Kpi label="M3 · Bog‘lanish" value={pct(sum('m3_talked'), sum('leads_total'))} />
        <Kpi tone="dark" label="M4 · Tasdiqlangan summa" value={money(sum('m4_sum'))} hint={<span className="text-sidebar-fg">{sum('m4_orders')} ta · kutmoqda {sum('m4_pending')}</span>} />
        <Kpi label="M5 · Vykup" value="—" hint="ma’lumot eski ERP’da" />
        <Kpi label="M6 · Eski mijoz ulushi" value={pct(sum('m6_returning'), sum('m6_total'))} />
      </div>
      <Card className="overflow-hidden">
        <CardTitle>Kunlar kesimida</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-muted text-left text-xs text-subtle">
              <tr>
                {['Kun', 'Xona', 'Lidlar', 'M1 o‘rt / p90', 'M2', 'M3', 'M4 soni', 'M4 summa', 'Kutmoqda', 'M6'].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold first:pl-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.rows.map((r) => (
                <tr key={`${r.day}-${r.room_id}`}>
                  <td className="px-3 py-2 pl-5 whitespace-nowrap">{date(`${r.day}T12:00:00+05:00`)}</td>
                  <td className="px-3 py-2">{roomName(r.room_id)}</td>
                  <td className="px-3 py-2">{r.leads_total}</td>
                  <td className="px-3 py-2">{r.m1_avg_minutes != null ? `${r.m1_avg_minutes} / ${r.m1_p90_minutes} daq` : '—'}</td>
                  <td className="px-3 py-2">{r.m2_lost}</td>
                  <td className="px-3 py-2">{r.m3_pct}%</td>
                  <td className="px-3 py-2">{r.m4_orders}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{money(r.m4_sum)}</td>
                  <td className="px-3 py-2">{r.m4_pending}</td>
                  <td className="px-3 py-2">{pct(r.m6_returning, r.m6_total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card className="overflow-hidden">
        <CardTitle>Operatorlar (M7)</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-muted text-left text-xs text-subtle">
              <tr>
                {['Operator', 'Xona', 'Faol lidlar', 'Bugun urinish', 'Bugun ish soati', 'Urinish / soat', 'Oy: buyurtma', 'Oy: summa', 'Oy: kechikish'].map((h) => (
                  <th key={h} className="px-3 py-2 font-semibold first:pl-5">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.ops.map((o) => (
                <tr key={o.full_name}>
                  <td className="px-3 py-2 pl-5 font-semibold">{o.full_name}</td>
                  <td className="px-3 py-2">{roomName(o.room_id)}</td>
                  <td className="px-3 py-2">{o.active_leads}</td>
                  <td className="px-3 py-2">{o.attempts_today}</td>
                  <td className="px-3 py-2">{o.hours}</td>
                  <td className="px-3 py-2">{o.hours > 0 ? (o.attempts_today / o.hours).toFixed(1) : '—'}</td>
                  <td className="px-3 py-2">{o.orders_month}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{money(o.sum_month)}</td>
                  <td className={`px-3 py-2 ${o.late_month > 0 ? 'font-semibold text-danger' : ''}`}>{o.late_month}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
