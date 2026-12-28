import Link from 'next/link';
import { DateField } from '@/components/date-time-fields';
import { FilterForm } from '@/components/filter-form';
import { Card, CardTitle, Kpi, LinkButton, PageHeader, segItem, segTrack } from '@/components/ui';
import { Buyout, CUTS, type BuyoutReport, type Cut } from '@/features/analytics/buyout';
import { Repeat, REPEAT_CUTS, type RepeatCut, type RepeatReport } from '@/features/analytics/repeat';
import { CourseResults, COURSE_CUTS, type CourseCut, type CourseReport } from '@/features/analytics/course';
import { FirstCall, type FirstCallReport } from '@/features/analytics/first-call';
import { BestHours, CallTimes, type CallCell } from '@/features/analytics/call-times';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, pct } from '@/lib/format';
import { REASON_LABEL, type LostReason } from '@/lib/labels';
import { PERIODS, periodRange } from '@/lib/period';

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
  by_source: Row[];
  by_product: Row[];
  reasons: { reason: LostReason; count: number }[];
  orders_in_period: { count: number; sum: number };
  daily: { day: string; leads: number; orders: number }[];
}

export default async function AnalyticsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const me = await requireMe();
  const sp = await searchParams;
  const r = periodRange(sp);
  const source = sp.manba && /^[0-9a-f-]{36}$/i.test(sp.manba) ? sp.manba : null;
  const product = sp.mahsulot && /^[0-9a-f-]{36}$/i.test(sp.mahsulot) ? sp.mahsulot : null;
  // U41: everybody starts with one simple page; the ROP and the admin keep the full reports on the second one.
  const detail = me.role !== 'operator' && sp.bolim === 'batafsil';
  const metric = sp.vaqt === 'sotuv' ? 'sotuv' : 'kotarish';
  const cut: Cut = CUTS.find(([k]) => k === sp.kesim)?.[0] ?? 'operator';
  const cut2: RepeatCut = REPEAT_CUTS.find(([k]) => k === sp.qkesim)?.[0] ?? 'operator';
  const cut3: CourseCut = COURSE_CUTS.find(([k]) => k === sp.nkesim)?.[0] ?? 'operator';
  const { a, buyout, repeat, course, firstCall, sources, products, cells } = await db(me, async (tx) => {
    const [[x], [bo], [rr], [cr], [fc], sources, products, [ct]] = await Promise.all([
      tx.q<{ a: A }>('select public.analytics($1, $2, $3, $4) as a', [r.from, r.to, source, product]),
      tx.q<{ b: BuyoutReport }>('select public.buyout_report($1, $2, $3, $4) as b', [r.from, r.to, source, product]),
      detail
        ? tx.q<{ r: RepeatReport }>('select public.repeat_report($1, $2, $3, $4) as r', [r.from, r.to, source, product])
        : [],
      detail
        ? tx.q<{ r: CourseReport }>('select public.course_report($1, $2, $3, $4) as r', [r.from, r.to, source, product])
        : [],
      detail
        ? tx.q<{ r: FirstCallReport }>('select public.first_call_report($1, $2, $3, $4) as r', [
            r.from,
            r.to,
            source,
            product,
          ])
        : [],
      tx.q<{ id: string; name: string }>('select id, name from public.sources order by created_at'),
      tx.q<{ id: string; name: string }>('select id, name from public.products order by sort'),
      tx.q<{ r: { cells: CallCell[] } }>(
        `select public.call_times(((now() at time zone 'Asia/Tashkent')::date - 89), (now() at time zone 'Asia/Tashkent')::date) as r`,
      ),
    ]);
    return { a: x!.a, buyout: bo!.b, repeat: rr?.r, course: cr?.r, firstCall: fc?.r, sources, products, cells: ct!.r.cells };
  });
  const f = a.funnel;
  const steps = [
    { label: 'Lid keldi', n: f.leads },
    { label: 'Qo‘ng‘iroq qilindi', n: f.called },
    { label: 'Gaplashildi', n: f.contacted },
    { label: 'Zakaz bo‘ldi', n: f.confirmed },
  ];
  const link = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (detail) p.set('bolim', 'batafsil');
    if (source) p.set('manba', source);
    if (product) p.set('mahsulot', product);
    if (cut !== 'operator') p.set('kesim', cut);
    if (cut2 !== 'operator') p.set('qkesim', cut2);
    if (cut3 !== 'operator') p.set('nkesim', cut3);
    for (const [k, v] of Object.entries(extra)) p.set(k, v);
    return `/analitika?${p}`;
  };
  /** Same page and filters, one table's cut changed. */
  const cutHref = (param: string, value: string, anchor: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string'));
    p.set(param, value);
    return `/analitika?${p}#${anchor}`;
  };
  const tabHref = (tab: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => typeof e[1] === 'string'));
    if (tab === 'umumiy') p.delete('bolim');
    else p.set('bolim', tab);
    return `/analitika${p.size ? `?${p}` : ''}`;
  };
  const maxDaily = Math.max(1, ...a.daily.map((d) => d.leads));
  const lostTotal = a.reasons.reduce((s, x) => s + x.count, 0);

  return (
    <>
      <PageHeader
        title="Analitika"
        subtitle={`${date(r.from)} — ${date(r.to)}`}
        actions={
          me.role !== 'operator' && (
            <nav aria-label="Bo‘lim" className={segTrack()}>
              {(
                [
                  ['umumiy', 'Umumiy', !detail],
                  ['batafsil', 'Batafsil', detail],
                ] as const
              ).map(([k, l, on]) => (
                <Link key={k} href={tabHref(k)} aria-current={on ? 'page' : undefined} className={segItem(on)}>
                  {l}
                </Link>
              ))}
            </nav>
          )
        }
      />

      <div className="flex flex-wrap items-end gap-2">
        <div className={segTrack()} role="group" aria-label="Davr">
          {PERIODS.map(([k, l]) => (
            <Link
              key={k}
              href={link({ davr: k })}
              aria-current={r.key === k ? 'page' : undefined}
              className={segItem(r.key === k)}
            >
              {l}
            </Link>
          ))}
        </div>
        <FilterForm className="flex flex-wrap items-end gap-2" action="/analitika">
          {detail && <input type="hidden" name="bolim" value="batafsil" />}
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
          {me.role !== 'operator' && (
            <>
              <select
                name="manba"
                defaultValue={source ?? ''}
                aria-label="Manba"
                className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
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
                className="min-h-10 rounded-xl border border-line bg-card px-3 text-sm"
              >
                <option value="">Barcha mahsulotlar</option>
                {products.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </>
          )}
          {cut !== 'operator' && <input type="hidden" name="kesim" value={cut} />}
          {cut2 !== 'operator' && <input type="hidden" name="qkesim" value={cut2} />}
          {cut3 !== 'operator' && <input type="hidden" name="nkesim" value={cut3} />}
        </FilterForm>
      </div>

      {detail ? (
        <>
          {firstCall && <FirstCall r={firstCall} />}
          <Buyout r={buyout} cut={cut} hrefFor={(k) => cutHref('kesim', k, 'buyout-title')} />
          {repeat && <Repeat r={repeat} cut={cut2} hrefFor={(k) => cutHref('qkesim', k, 'repeat-title')} />}
          {course && <CourseResults r={course} cut={cut3} hrefFor={(k) => cutHref('nkesim', k, 'course-title')} />}

          <div className="grid gap-4 lg:grid-cols-2 [&>*]:min-w-0">
            <BreakdownTable title="Manba bo‘yicha" rows={a.by_source} />
            <BreakdownTable title="Mahsulot bo‘yicha" rows={a.by_product} />
          </div>

          <div className="grid gap-4 [&>*]:min-w-0">
            <Card>
              <CardTitle>Kunlik: kelgan lid va tasdiqlangan zakaz</CardTitle>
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
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 [&>*]:min-w-0" data-kpis>
            <Kpi
              label="Kelgan lidlar"
              value={`${number(f.leads)} ta`}
              hint={`${number(f.contacted)} tasi bilan gaplashildi`}
            />
            <Kpi
              label="Tasdiqlangan zakazlar"
              value={`${number(a.orders_in_period.count)} ta`}
              hint={money(a.orders_in_period.sum)}
            />
            <Kpi
              label="Lid zakaz bo‘ldi"
              value={pct(f.confirmed, f.leads)}
              hint={`${f.leads} liddan ${f.confirmed} tasi`}
            />
            <Kpi
              label="Mijoz olib qoldi (vykup)"
              value={pct(buyout.totals.delivered, buyout.totals.handed)}
              hint={`kuryerdagi ${buyout.totals.handed} tadan ${buyout.totals.delivered} tasi`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-5 [&>*]:min-w-0">
            <Card className="lg:col-span-3">
              <CardTitle>Lidlar qayergacha yetdi</CardTitle>
              {f.leads === 0 ? (
                <div className="flex flex-col items-start gap-3 px-5 pb-5 text-sm text-subtle">
                  Bu davrda yangi lid kelmagan.
                  {r.key !== '30' && (
                    <LinkButton href={link({ davr: '30' })} variant="outline" size="sm">
                      So‘nggi 30 kunni ko‘rish
                    </LinkButton>
                  )}
                </div>
              ) : (
                <ol className="flex flex-col gap-3.5 px-5 pt-1 pb-5">
                  {steps.map((s) => (
                    <li
                      key={s.label}
                      className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[9.5rem_1fr_6rem]"
                    >
                      <span className="font-semibold">{s.label}</span>
                      <span
                        className="h-3 overflow-hidden rounded-full bg-muted max-sm:order-last max-sm:col-span-2"
                        aria-hidden
                      >
                        <span
                          className="block h-full rounded-full bg-action"
                          style={{ width: `${s.n ? Math.max(1.5, (100 * s.n) / f.leads) : 0}%` }}
                        />
                      </span>
                      <span className="text-right whitespace-nowrap tabular-nums">
                        <b className="text-base">{number(s.n)}</b>{' '}
                        <span className="inline-block w-10 text-subtle">{pct(s.n, f.leads)}</span>
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card className="lg:col-span-2">
              <CardTitle>Nega olishmadi</CardTitle>
              {a.reasons.length === 0 ? (
                <p className="px-5 pb-5 text-sm text-subtle">Bu davrda rad etgan mijoz yo‘q.</p>
              ) : (
                <ul className="flex flex-col divide-y divide-line px-5 pb-3 text-sm">
                  {a.reasons.map((x) => (
                    <li key={x.reason} className="flex items-baseline justify-between gap-3 py-2">
                      <span>{REASON_LABEL[x.reason]}</span>
                      <span className="whitespace-nowrap tabular-nums">
                        <b>{x.count}</b>{' '}
                        <span className="inline-block w-10 text-right text-subtle">{pct(x.count, lostTotal)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <BestHours cells={cells} />
        </>
      )}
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
