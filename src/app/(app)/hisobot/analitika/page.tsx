import Link from 'next/link';
import { Card, CardTitle, EmptyState, Kpi, PageHeader, cx } from '@/components/ui';
import { funnel, lostReasons, rangeStart, speedToLead, type Range } from '@/features/reports/analytics';
import { db, requireMe } from '@/lib/auth';
import { duration, localDateISO, pct } from '@/lib/format';
import { STAGE_LABEL } from '@/lib/labels';

export const metadata = { title: 'Analitika' };

const RANGES: { id: Range; label: string }[] = [
  { id: 'kun7', label: '7 kun' },
  { id: 'kun30', label: '30 kun' },
  { id: 'oy', label: 'Shu oy' },
];

/** S19 analytics (D-38): speed to lead in working hours, funnel effectiveness, why leads are lost. */
export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe(['manager', 'director', 'admin']);
  const sp = await searchParams;
  const range: Range = RANGES.some((r) => r.id === sp.davr) ? (sp.davr as Range) : 'kun30';
  const from = rangeStart(range, localDateISO());
  const data = await db(me, async (tx) => {
    const rooms = await tx.q<{ id: string; name: string }>('select id, name from public.rooms order by name');
    const room = me.role === 'manager' ? me.room_id : (rooms.find((r) => r.id === sp.xona)?.id ?? null);
    const p = { from, room };
    return {
      rooms,
      room,
      speed: await speedToLead(tx, p),
      funnel: await funnel(tx, p),
      lost: await lostReasons(tx, p),
    };
  });
  const roomName = data.room ? (data.rooms.find((r) => r.id === data.room)?.name ?? '') : 'hamma xonalar';
  const href = (davr: Range, xona: string | null) =>
    `/hisobot/analitika?davr=${davr}${xona && me.role !== 'manager' ? `&xona=${xona}` : ''}`;
  const s = data.speed.total;
  const mins = (m: number | null) => (m == null ? '—' : m < 60 ? `${m} daq` : duration(m));

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Analitika"
        subtitle={`${roomName} · ${from} dan beri · ish vaqti bo‘yicha (smenalar, dushanba–shanba)`}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            <Link href="/hisobot" className="mr-2 text-sm font-semibold text-primary-strong hover:underline">
              ← Kunlik hisobot
            </Link>
            {RANGES.map((r) => (
              <Link
                key={r.id}
                href={href(r.id, data.room)}
                aria-current={r.id === range ? 'page' : undefined}
                className={cx(
                  'rounded-full px-3 py-1 text-sm font-semibold',
                  r.id === range ? 'bg-primary text-white' : 'bg-muted text-subtle',
                )}
              >
                {r.label}
              </Link>
            ))}
            {me.role !== 'manager' &&
              [{ id: '', name: 'Hammasi' }, ...data.rooms].map((r) => (
                <Link
                  key={r.id}
                  href={href(range, r.id || null)}
                  className={cx(
                    'rounded-full px-3 py-1 text-sm font-semibold',
                    (data.room ?? '') === r.id ? 'bg-sidebar text-white' : 'bg-muted text-subtle',
                  )}
                >
                  {r.name}
                </Link>
              ))}
          </div>
        }
      />

      <Card className="p-5">
        <CardTitle>Bog‘lanish tezligi</CardTitle>
        <p className="mb-3 text-sm text-subtle">
          Lid kelgandan birinchi qo‘ng‘iroq urinishigacha ish vaqtida qancha o‘tdi. Tunda yoki yakshanba kelgan lidning
          soati ish boshlanganda yuradi.
        </p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="speed">
          <Kpi label="Mediana" value={mins(s.median)} hint="odatiy lid" />
          <Kpi label="O‘rtacha" value={mins(s.avg)} />
          <Kpi
            label="15 daqiqa ichida"
            value={pct(s.within15, s.contacted)}
            hint={`${s.within15} / ${s.contacted} lid`}
          />
          <Kpi
            label="Hali bog‘lanilmagan"
            value={s.notContacted}
            tone={s.notContacted > 0 ? 'danger' : undefined}
            hint={`${s.leads} ta lid keldi`}
          />
        </div>
        {data.speed.byOperator.length > 0 && (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-muted text-left text-xs text-subtle">
                <tr>
                  {['Operator', 'Lidlar', 'Mediana', 'O‘rtacha', '15 daq ichida', 'Bog‘lanilmagan'].map((h) => (
                    <th key={h} className="px-3 py-2 font-semibold first:px-5">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.speed.byOperator.map((o) => (
                  <tr key={o.id}>
                    <td className="px-5 py-2 font-semibold">{o.name}</td>
                    <td className="px-3 py-2 tabular-nums">{o.leads}</td>
                    <td className="px-3 py-2 tabular-nums">{mins(o.median)}</td>
                    <td className="px-3 py-2 tabular-nums">{mins(o.avg)}</td>
                    <td className="px-3 py-2 tabular-nums">{pct(o.within15, o.contacted)}</td>
                    <td className={cx('px-3 py-2 tabular-nums', o.notContacted > 0 && 'font-semibold text-danger')}>
                      {o.notContacted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <CardTitle>Voronka samaradorligi</CardTitle>
        {data.funnel.worst && (
          <p
            className="mb-3 rounded-xl bg-[#FEF3C7] px-3 py-2 text-sm font-semibold text-[#92400E] dark:bg-[#3a2a06] dark:text-[#fcd34d]"
            data-testid="funnel-worst"
          >
            Eng ko‘p lid «{STAGE_LABEL[data.funnel.worst.stage]}» etapidan keyin yo‘qolyapti: {data.funnel.worst.lost}{' '}
            ta
          </p>
        )}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm" data-testid="funnel">
            <thead className="bg-muted text-left text-xs text-subtle">
              <tr>
                {['Etap', 'Kirdi', 'Keyingisiga o‘tdi', 'Yo‘qotildi', 'Hozir shu yerda', 'O‘rtacha turgan vaqt'].map(
                  (h) => (
                    <th key={h} className="px-3 py-2 font-semibold first:px-5">
                      {h}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {data.funnel.stages.map((st) => {
                const closed = st.moved + st.lost;
                return (
                  <tr key={st.stage}>
                    <td className="px-5 py-2.5 font-semibold">{STAGE_LABEL[st.stage]}</td>
                    <td className="px-3 py-2.5 tabular-nums">{st.entered}</td>
                    <td className="px-3 py-2.5">
                      {st.stage === 'ordered' || st.stage === 'lost' ? (
                        '—'
                      ) : (
                        <Bar
                          value={st.moved}
                          of={st.entered}
                          label={`${st.moved} · ${pct(st.moved, st.entered)}`}
                          title={`${st.moved} ta lid keyingi etapga o‘tdi (${closed} tadan yopilgan)`}
                        />
                      )}
                    </td>
                    <td className={cx('px-3 py-2.5 tabular-nums', st.lost > 0 && 'text-danger')}>
                      {st.stage === 'lost' ? '—' : st.lost}
                    </td>
                    <td className="px-3 py-2.5 tabular-nums">{st.still}</td>
                    <td className="px-3 py-2.5 tabular-nums">
                      {st.avgMinutes == null ? '—' : duration(st.avgMinutes)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="p-5">
        <CardTitle>Lidlar nega yo‘qolyapti</CardTitle>
        {data.lost.total === 0 ? (
          <EmptyState title="Bu davrda yo‘qotilgan lid yo‘q" />
        ) : (
          <>
            <p className="mb-3 text-sm text-subtle">Bu davrda {data.lost.total} ta lid yo‘qotildi.</p>
            <ul className="flex flex-col gap-2" data-testid="lost-reasons">
              {data.lost.rows.map((r) => (
                <li
                  key={`${r.kind}-${r.label}`}
                  className="grid grid-cols-[minmax(140px,220px)_1fr] items-center gap-3 text-sm"
                >
                  <span className="truncate font-semibold">{r.label}</span>
                  <Bar
                    value={r.n}
                    of={data.lost.rows[0]!.n}
                    label={`${r.n} · ${r.pct}%`}
                    title={`${r.label}: ${r.n} ta lid, ${r.pct}%`}
                  />
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
    </div>
  );
}

/** One horizontal bar (single series: one colour, value written next to it, native tooltip). */
function Bar({ value, of, label, title }: { value: number; of: number; label: string; title: string }) {
  const w = of > 0 ? Math.max(2, Math.round((100 * value) / of)) : 0;
  return (
    <span className="flex items-center gap-2" title={title}>
      <span className="h-2.5 w-40 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className="block h-full rounded-full bg-primary" style={{ width: `${w}%` }} />
      </span>
      <span className="text-xs whitespace-nowrap text-subtle tabular-nums">{label}</span>
    </span>
  );
}
