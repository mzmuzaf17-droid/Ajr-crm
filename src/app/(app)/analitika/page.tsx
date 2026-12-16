import Link from 'next/link';
import { Card, CardTitle, cx, Kpi, PageHeader } from '@/components/ui';
import { CallTimes, type CallCell } from '@/features/analytics/call-times';
import { db, requireMe } from '@/lib/auth';
import { date, duration, localDateISO, money, number, pct } from '@/lib/format';
import { REASON_LABEL, STAGE_LABEL, STAGES, type LostReason, type Stage } from '@/lib/labels';

export const metadata = { title: 'Analitika' };

interface Row {
  name: string;
  leads: number;
  contacted: number;
  confirmed: number;
  sum: number;
}
interface A {
  funnel: { leads: number; called: number; contacted: number; confirmed: number; confirmed_sum: number };
  stages: Partial<Record<Stage, number>>;
  by_source: Row[];
  by_product: Row[];
  reasons: { reason: string; count: number }[];
  no_answer_now: number;
  avg_first_call_min: number | null;
  avg_confirm_days: number | null;
  orders_in_period: { count: number; sum: number };
  daily: { day: string; leads: number; orders: number }[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = [
  ['bugun', 'Bugun'],
  ['hafta', '7 kun'],
  ['oy', 'Shu oy'],
  ['30', '30 kun'],
] as const;

function range(sp: Record<string, string | undefined>): { from: string; to: string; key: string } {
  const today = localDateISO();
  const back = (n: number) => localDateISO(new Date(Date.now() - n * 86400_000));
  if (sp.dan && DAY.test(sp.dan) && sp.gacha && DAY.test(sp.gacha) && sp.dan <= sp.gacha)
    return { from: sp.dan, to: sp.gacha, key: 'tanlov' };
  switch (sp.davr) {
    case 'bugun':
      return { from: today, to: today, key: 'bugun' };
    case 'hafta':
      return { from: back(6), to: today, key: 'hafta' };
    case '30':
      return { from: back(29), to: today, key: '30' };
    default:
      return { from: `${today.slice(0, 8)}01`, to: today, key: 'oy' };
  }
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const r = range(sp);
  const source = sp.manba && /^[0-9a-f-]{36}$/i.test(sp.manba) ? sp.manba : null;
  const product = sp.mahsulot && /^[0-9a-f-]{36}$/i.test(sp.mahsulot) ? sp.mahsulot : null;
  const metric = sp.vaqt === 'sotuv' ? 'sotuv' : 'kotarish';
  const { a, sources, products, cells, stays } = await db(me, async (tx) => {
    const [[x], sources, products, [ct], stays] = await Promise.all([
      tx.q<{ a: A }>('select public.analytics($1, $2, $3, $4) as a', [r.from, r.to, source, product]),
      tx.q<{ id: string; name: string }>('select id, name from public.sources order by created_at'),
      tx.q<{ id: string; name: string }>('select id, name from public.products order by sort'),
      tx.q<{ r: { cells: CallCell[] } }>(
        `select public.call_times(((now() at time zone 'Asia/Tashkent')::date - 89), (now() at time zone 'Asia/Tashkent')::date) as r`,
      ),
      tx.q<{ stage: Stage; stints: number; avg_hours: number; median_hours: number }>(
        'select * from public.stage_times($1, $2)',
        [r.from, r.to],
      ),
    ]);
    return { a: x!.a, sources, products, cells: ct!.r.cells, stays };
  });
  const f = a.funnel;
  const steps = [
    { label: 'Lid keldi', n: f.leads },
    { label: 'Qo‘ng‘iroq qilindi', n: f.called },
    { label: 'Bog‘lanildi (gaplashdik)', n: f.contacted },
    { label: 'Buyurtma tasdiqlandi', n: f.confirmed },
  ];
  const link = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (source) p.set('manba', source);
    if (product) p.set('mahsulot', product);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/analitika?${p}`;
  };
  const maxDaily = Math.max(1, ...a.daily.map((d) => d.leads));
  const lostTotal = a.reasons.reduce((s, x) => s + x.count, 0);

  return (
    <>
      <PageHeader
        title="Analitika"
        subtitle={`${date(r.from)} — ${date(r.to)}: shu davrda kelgan lidlar qayergacha yetdi`}
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex rounded-xl border border-line bg-card p-1" role="group" aria-label="Davr">
          {PERIODS.map(([k, l]) => (
            <Link
              key={k}
              href={link({ davr: k })}
              aria-current={r.key === k ? 'page' : undefined}
              className={cx(
                'flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold',
                r.key === k ? 'bg-primary text-primary-fg' : 'text-subtle hover:bg-muted',
              )}
            >
              {l}
            </Link>
          ))}
        </div>
        <form className="flex flex-wrap items-end gap-2" action="/analitika">
          <input
            type="date"
            name="dan"
            defaultValue={r.from}
            aria-label="Sanadan"
            className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
          />
          <input
            type="date"
            name="gacha"
            defaultValue={r.to}
            aria-label="Sanagacha"
            className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
          />
          <select
            name="manba"
            defaultValue={source ?? ''}
            aria-label="Manba"
            className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
          >
            <option value="">Barcha manbalar</option>
            {sources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            name="mahsulot"
            defaultValue={product ?? ''}
            aria-label="Mahsulot"
            className="min-h-10 rounded-[10px] border border-line bg-card px-3 text-sm"
          >
            <option value="">Barcha mahsulotlar</option>
            {products.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="min-h-10 rounded-[12px] border border-line bg-card px-4 text-sm font-semibold hover:bg-muted"
          >
            Ko‘rsatish
          </button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <Kpi label="Kelgan lidlar" value={number(f.leads)} />
        <Kpi
          label="Lid → buyurtma"
          value={pct(f.confirmed, f.leads)}
          hint={`${f.confirmed} ta, ${money(f.confirmed_sum)}`}
        />
        <Kpi
          label="Birinchi qo‘ng‘iroqqacha (o‘rtacha)"
          value={a.avg_first_call_min == null ? '—' : duration(a.avg_first_call_min)}
        />
        <Kpi label="Buyurtmagacha (o‘rtacha)" value={a.avg_confirm_days == null ? '—' : `${a.avg_confirm_days} kun`} />
      </div>

      <Card>
        <CardTitle>Voronka: mijozdan buyurtmagacha</CardTitle>
        <ol className="flex flex-col gap-3 px-5 pb-5">
          {steps.map((s, i) => (
            <li key={s.label} className="flex flex-col gap-1">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold">
                  {i + 1}. {s.label}
                </span>
                <span className="text-right">
                  <b>{number(s.n)}</b>
                  <span className="ml-2 text-subtle">
                    {i === 0 ? '100%' : `${pct(s.n, f.leads)} · oldingi qadamdan ${pct(s.n, steps[i - 1]!.n)}`}
                  </span>
                </span>
              </div>
              <div className="h-7 overflow-hidden rounded-lg bg-muted">
                <div
                  className="h-full rounded-lg bg-primary"
                  style={{ width: f.leads ? `${Math.max(1, (100 * s.n) / f.leads)}%` : '0%', opacity: 1 - i * 0.15 }}
                />
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-5 py-3 text-xs text-subtle">
          <span>Hozirgi holati:</span>
          {STAGES.filter((s) => a.stages[s]).map((s) => (
            <span key={s}>
              {STAGE_LABEL[s]}: <b className="text-fg">{a.stages[s]}</b>
            </span>
          ))}
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <BreakdownTable title="Manba bo‘yicha" rows={a.by_source} />
        <BreakdownTable title="Mahsulot bo‘yicha" rows={a.by_product} />
      </div>

      <Card className="min-w-0 overflow-x-auto">
        <CardTitle>Etapda qancha turadi</CardTitle>
        {stays.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-subtle">Shu davrda etap o‘zgarmagan</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-subtle">
              <tr className="border-b border-line">
                <th className="px-5 py-2 font-semibold">Etap</th>
                <th className="px-5 py-2 text-right font-semibold">Odatda (mediana)</th>
                <th className="px-5 py-2 text-right font-semibold">O‘rtacha</th>
                <th className="px-5 py-2 text-right font-semibold">Lidlar</th>
              </tr>
            </thead>
            <tbody>
              {STAGES.flatMap((st) => stays.filter((x) => x.stage === st)).map((x) => (
                <tr key={x.stage} className="border-b border-line last:border-0">
                  <td className="px-5 py-2">{STAGE_LABEL[x.stage]}</td>
                  <td className="px-5 py-2 text-right font-semibold tabular-nums">{duration(x.median_hours * 60)}</td>
                  <td className="px-5 py-2 text-right tabular-nums text-subtle">{duration(x.avg_hours * 60)}</td>
                  <td className="px-5 py-2 text-right tabular-nums">{number(x.stints)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card>
          <CardTitle>Rad etish sabablari</CardTitle>
          <ul className="flex flex-col gap-2 px-5 pb-5 text-sm">
            {a.reasons.length === 0 && (
              <li className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-subtle">
                Shu davrda rad etilgan lid yo‘q
              </li>
            )}
            {a.reasons.map((x) => (
              <li key={x.reason} className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span>{REASON_LABEL[x.reason as LostReason] ?? x.reason}</span>
                  <span>
                    <b>{x.count}</b> <span className="text-subtle">{pct(x.count, lostTotal)}</span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-danger"
                    style={{ width: `${(100 * x.count) / Math.max(1, lostTotal)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
          <div className="border-t border-line px-5 py-3 text-xs text-subtle">
            Hozir “{STAGE_LABEL.no_answer}”da: {a.no_answer_now} ta
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Kunlik: kelgan lid va tasdiqlangan buyurtma</CardTitle>
          <div className="px-5 pb-5">
            <div
              className="flex h-40 items-end justify-around gap-1"
              role="img"
              aria-label="Kunlik lid va buyurtma grafigi"
            >
              {a.daily.map((d) => (
                <div
                  key={d.day}
                  className="flex h-full max-w-14 flex-1 items-end gap-px"
                  title={`${date(d.day)}: ${d.leads} lid, ${d.orders} buyurtma`}
                >
                  <div
                    className="flex-1 rounded-t-sm bg-primary/35"
                    style={{ height: `${(100 * d.leads) / maxDaily}%` }}
                  />
                  <div
                    className="flex-1 rounded-t-sm bg-success"
                    style={{ height: `${(100 * d.orders) / maxDaily}%` }}
                  />
                </div>
              ))}
            </div>
            <div className="mt-2 flex flex-wrap justify-between gap-2 text-xs text-subtle">
              <span>{a.daily[0] ? date(a.daily[0].day) : ''}</span>
              <span className="flex gap-3">
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-primary/35" aria-hidden /> Lid
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-success" aria-hidden /> Buyurtma
                </span>
              </span>
              <span>{a.daily.length ? date(a.daily[a.daily.length - 1]!.day) : ''}</span>
            </div>
            <p className="mt-3 text-sm">
              Shu davrda tasdiqlangan barcha buyurtmalar: <b>{a.orders_in_period.count}</b> ta,{' '}
              <b>{money(a.orders_in_period.sum)}</b>
            </p>
          </div>
        </Card>

        <CallTimes
          cells={cells}
          metric={metric}
          hrefFor={(m) => {
            const p = new URLSearchParams(
              Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string'),
            );
            p.set('vaqt', m);
            return `/analitika?${p}`;
          }}
        />
      </div>
    </>
  );
}

function BreakdownTable({ title, rows }: { title: string; rows: Row[] }) {
  return (
    <Card className="overflow-hidden">
      <CardTitle>{title}</CardTitle>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[460px] text-sm">
          <thead className="border-y border-line bg-muted text-left text-xs text-subtle">
            <tr>
              <th className="px-4 py-2 font-semibold">Nomi</th>
              <th className="px-4 py-2 text-right font-semibold">Lid</th>
              <th className="px-4 py-2 text-right font-semibold">Bog‘lanildi</th>
              <th className="px-4 py-2 text-right font-semibold">Buyurtma</th>
              <th className="px-4 py-2 text-right font-semibold">Konversiya</th>
              <th className="px-4 py-2 text-right font-semibold">Summa</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-4 text-center text-subtle">
                  Ma’lumot yo‘q
                </td>
              </tr>
            )}
            {rows.map((r) => (
              <tr key={r.name} className="border-b border-line last:border-0">
                <td className="px-4 py-2 font-medium whitespace-nowrap">{r.name}</td>
                <td className="px-4 py-2 text-right">{r.leads}</td>
                <td className="px-4 py-2 text-right">{r.contacted}</td>
                <td className="px-4 py-2 text-right">{r.confirmed}</td>
                <td className="px-4 py-2 text-right font-semibold">{pct(r.confirmed, r.leads)}</td>
                <td className="px-4 py-2 text-right whitespace-nowrap">{money(r.sum)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
