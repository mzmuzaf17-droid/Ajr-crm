import Link from 'next/link';
import { Card, CardTitle, cx, Kpi, PageHeader } from '@/components/ui';
import { CallTimes } from '@/features/analytics/call-times';
import { readCallTimes, readReport, type ReportPipeline, type Row } from '@/features/analytics/queries';
import { db, requireMe } from '@/lib/auth';
import { date, duration, localDateISO, money, number, pct } from '@/lib/format';
import { REASON_LABEL, STAGE_LABEL, STAGES } from '@/lib/labels';

export const metadata = { title: 'Analitika' };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SCOPES = [
  ['hammasi', 'Hammasi'],
  ['lidlar', 'Lidlar'],
  ['baza', 'Baza'],
] as const;
const dateValue = (v: string) => {
  if (!DAY.test(v) || v.startsWith('0000')) return Number.NaN;
  const t = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === v ? t.getTime() : Number.NaN;
};
const PERIODS = [
  ['bugun', 'Bugun'],
  ['hafta', '7 kun'],
  ['oy', 'Shu oy'],
  ['30', '30 kun'],
] as const;

function range(sp: Record<string, string | undefined>): { from: string; to: string; key: string } {
  const today = localDateISO();
  const back = (n: number) => localDateISO(new Date(Date.now() - n * 86400_000));
  if (sp.dan && sp.gacha) {
    const from = dateValue(sp.dan),
      to = dateValue(sp.gacha);
    if (from <= to && to - from < 366 * 86400_000) return { from: sp.dan, to: sp.gacha, key: 'tanlov' };
  }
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
  const badRange = Boolean((sp.dan || sp.gacha) && r.key !== 'tanlov');
  const pipeline: ReportPipeline = sp.bolim === 'lidlar' || sp.bolim === 'baza' ? sp.bolim : null;
  const scope = pipeline ?? 'hammasi';
  const scopeLabel = SCOPES.find(([key]) => key === scope)![1];
  const source = sp.manba && UUID.test(sp.manba) ? sp.manba : null;
  const product = sp.mahsulot && UUID.test(sp.mahsulot) ? sp.mahsulot : null;
  const metric = sp.vaqt === 'sotuv' ? 'sotuv' : 'kotarish';
  const { a, sources, products, cells } = await db(me, async (tx) => {
    const [a, sources, products, cells] = await Promise.all([
      readReport(tx, r.from, r.to, source, product, pipeline),
      tx.q<{ id: string; name: string }>('select id, name from public.sources order by created_at'),
      tx.q<{ id: string; name: string }>('select id, name from public.products order by sort'),
      readCallTimes(tx, source, product, pipeline),
    ]);
    return { a, sources, products, cells };
  });
  const f = a.funnel;
  const steps = [
    { label: pipeline === 'lidlar' ? 'Lid keldi' : 'Karta ochildi', n: f.leads },
    { label: 'Qo‘ng‘iroq qilindi', n: f.called },
    { label: 'Bog‘lanildi (gaplashdik)', n: f.contacted },
    { label: 'Buyurtma tasdiqlandi', n: f.confirmed },
  ];
  const link = (extra: Record<string, string>, keepRange = false) => {
    const p = new URLSearchParams();
    if (pipeline) p.set('bolim', pipeline);
    if (metric === 'sotuv') p.set('vaqt', metric);
    if (keepRange) {
      if (r.key === 'tanlov') {
        p.set('dan', r.from);
        p.set('gacha', r.to);
      } else p.set('davr', r.key);
    }
    if (source) p.set('manba', source);
    if (product) p.set('mahsulot', product);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    if (p.get('bolim') === 'hammasi') p.delete('bolim');
    return `/analitika?${p}`;
  };
  const maxDaily = Math.max(1, ...a.daily.map((d) => Math.max(d.leads, d.orders)));
  const lostTotal = a.reasons.reduce((s, x) => s + x.count, 0);

  return (
    <>
      <PageHeader title="Analitika" subtitle={`${scopeLabel} · ${date(r.from)} – ${date(r.to)}`} />

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex rounded-xl border border-line bg-card p-1" role="group" aria-label="Hisobot bo‘limi">
          {SCOPES.map(([k, label]) => (
            <Link
              key={k}
              href={link({ bolim: k }, true)}
              scroll={false}
              aria-current={scope === k ? 'page' : undefined}
              className={cx(
                'flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold',
                scope === k ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
              )}
            >
              {label}
            </Link>
          ))}
        </div>
        <div className="flex rounded-xl border border-line bg-card p-1" role="group" aria-label="Davr">
          {PERIODS.map(([k, l]) => (
            <Link
              key={k}
              href={link({ davr: k })}
              aria-current={r.key === k ? 'page' : undefined}
              className={cx(
                'flex min-h-9 items-center rounded-lg px-3 text-sm font-semibold',
                r.key === k ? 'bg-primary text-white' : 'text-subtle hover:bg-muted',
              )}
            >
              {l}
            </Link>
          ))}
        </div>
        <form
          className="flex flex-wrap items-end gap-2"
          action="/analitika"
          key={`${r.from}:${r.to}:${source}:${product}`}
        >
          {pipeline && <input name="bolim" type="hidden" value={pipeline} />}
          {metric === 'sotuv' && <input name="vaqt" type="hidden" value={metric} />}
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

      {badRange && (
        <p role="status" className="text-sm text-danger">
          Sana oralig‘i noto‘g‘ri yoki 366 kundan uzun. Standart davr ko‘rsatildi.
        </p>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0">
        <Kpi label={pipeline === 'lidlar' ? 'Kelgan lidlar' : 'Ochilgan kartalar'} value={number(f.leads)} />
        <Kpi
          label="Kartadan buyurtmagacha"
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
                    {i === 0
                      ? f.leads
                        ? '100%'
                        : '0%'
                      : `${pct(s.n, f.leads)} · oldingi qadamdan ${pct(s.n, steps[i - 1]!.n)}`}
                  </span>
                </span>
              </div>
              <div className="h-7 overflow-hidden rounded-lg bg-muted">
                <div
                  className="h-full rounded-lg bg-primary"
                  style={{
                    width: f.leads && s.n ? `${Math.max(1, (100 * s.n) / f.leads)}%` : '0%',
                    opacity: 1 - i * 0.15,
                  }}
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

      <div className="grid gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card>
          <CardTitle>Rad etish sabablari</CardTitle>
          <ul className="flex flex-col gap-2 px-5 pb-5 text-sm">
            {a.reasons.length === 0 && (
              <li className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-subtle">
                Shu davrda ochilgan kartalarda rad etish yo‘q
              </li>
            )}
            {a.reasons.map((x) => (
              <li key={x.reason} className="flex flex-col gap-1">
                <div className="flex justify-between">
                  <span>{REASON_LABEL[x.reason]}</span>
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
            Hozir “Ko‘tarmadi”da: {a.no_answer_now} ta
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Kunlik: ochilgan kartalar va tasdiqlangan buyurtmalar</CardTitle>
          <div className="px-5 pb-5">
            <div
              className="flex h-40 items-end justify-around gap-1"
              role="img"
              aria-label="Kunlik kartalar va buyurtmalar grafigi"
            >
              {a.daily.map((d) => (
                <div
                  key={d.day}
                  className="flex h-full max-w-14 flex-1 items-end gap-px"
                  title={`${date(d.day)}: ${d.leads} karta, ${d.orders} buyurtma`}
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
                  <span className="size-2 rounded-sm bg-primary/35" aria-hidden /> Karta
                </span>
                <span className="flex items-center gap-1">
                  <span className="size-2 rounded-sm bg-success" aria-hidden /> Buyurtma
                </span>
              </span>
              <span>{a.daily.length ? date(a.daily[a.daily.length - 1]!.day) : ''}</span>
            </div>
            <p className="mt-3 text-sm">
              Shu davrda tasdiqlangan buyurtmalar: <b>{a.orders_in_period.count}</b> ta,{' '}
              <b>{money(a.orders_in_period.sum)}</b>
            </p>
          </div>
        </Card>

        <CallTimes cells={cells} metric={metric} hrefFor={(m) => link({ vaqt: m }, true)} />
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
              <th className="px-4 py-2 text-right font-semibold">Karta</th>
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
