import { Trophy } from 'lucide-react';
import Link from 'next/link';
import { Avatar, Card, CardTitle, Notice, Stat } from '@/components/ui';
import { PRICE_FORMATS, PRICE_LABEL, PRICE_QTY } from '@/features/leads/prices';
import { priceTable } from '@/features/leads/queries';
import { loadRating } from '@/features/rating/queries';
import { PlaceBadge } from '@/features/rating/rating-table';
import { db, requireMe } from '@/lib/auth';
import { date, money, number, pct } from '@/lib/format';
import { ROLE_LABEL, STAFF_ROLES } from '@/lib/labels';
import { ProfileSettings } from './profile-settings';

export const metadata = { title: 'Profil' };

interface Info {
  login: string;
  sip_ext: string | null;
  created_at: Date;
  room_name: string | null;
  rop_name: string | null;
}
interface Results {
  plan: number;
  sold: number;
  orders: number;
  leads_month: number;
  confirmed_of_month_leads: number;
  pay: {
    total: number;
    commission: number;
    bonus: number;
    percent: number;
    to_next_bonus: number;
    bonus_amount: number;
  };
}

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ parol?: string }> }) {
  const me = await requireMe(STAFF_ROLES);
  const { parol } = await searchParams;
  const isOperator = me.role === 'operator';
  const { info, results, places, products, prices } = await db(me, async (tx) => {
    const [[info], products, prices] = await Promise.all([
      tx.q<Info>(
        `select u.login, u.sip_ext, u.created_at, r.name as room_name,
           (select string_agg(x.full_name, ', ' order by x.full_name) from public.users x
            where x.room_id = u.room_id and x.role = 'rop' and x.is_active) as rop_name
         from public.users u left join public.rooms r on r.id = u.room_id where u.id = $1`,
        [me.id],
      ),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      // The logistics does not sell: the table is closed to it.
      me.role === 'logistics' ? null : priceTable(tx),
    ]);
    if (!isOperator) return { info: info!, results: null, places: null, products, prices };
    const [[r], day, month] = await Promise.all([
      tx.q<Results>(
        `select (p->>'plan')::bigint as plan, (p->>'sold')::bigint as sold, (p->>'orders')::int as orders,
           (d->>'leads_month')::int as leads_month, (d->>'confirmed_of_month_leads')::int as confirmed_of_month_leads,
           d->'pay' as pay
         from public.plan_status() p, public.dashboard() d`,
      ),
      loadRating(tx, 'day'),
      loadRating(tx, 'month'),
    ]);
    const at = (rows: typeof day) => {
      const m = rows.find((x) => x.is_me);
      return m ? { place: m.place, of: rows.length, orders: m.orders } : null;
    };
    return { info: info!, results: r!, places: { day: at(day), month: at(month) }, products, prices };
  });
  const progress = results && results.plan > 0 ? Math.min(100, Math.round((100 * results.sold) / results.plan)) : null;

  return (
    <>
      {parol === 'ok' && <Notice tone="success">Parol almashtirildi.</Notice>}

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <Avatar name={me.full_name} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] leading-tight font-bold">{me.full_name}</h1>
          <p className="text-sm text-subtle">
            {ROLE_LABEL[me.role]}
            {info.room_name && ` · ${info.room_name}`}
          </p>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-1">
          <CardTitle>Asosiy ma’lumot</CardTitle>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 px-5 pb-5 text-sm">
            <dt className="text-subtle">Login</dt>
            <dd className="font-mono font-semibold">{info.login}</dd>
            <dt className="text-subtle">Rol</dt>
            <dd className="font-semibold">{ROLE_LABEL[me.role]}</dd>
            <dt className="text-subtle">Xona</dt>
            <dd className="font-semibold">{info.room_name ?? '—'}</dd>
            {me.role !== 'rop' && (
              <>
                <dt className="text-subtle">ROP</dt>
                <dd className="font-semibold">{info.rop_name ?? '—'}</dd>
              </>
            )}
            <dt className="text-subtle">Ichki raqam</dt>
            <dd className="font-semibold">
              {info.sip_ext ?? <span className="font-normal text-subtle">berilmagan</span>}
            </dd>
            <dt className="text-subtle">Tizimda</dt>
            <dd className="font-semibold">{date(info.created_at)}dan</dd>
          </dl>
        </Card>

        {results ? (
          <Card className="lg:col-span-2">
            <CardTitle>Shu oy natijam</CardTitle>
            <div className="flex flex-col gap-4 px-5 pb-5">
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                <Stat label="Reja" value={results.plan > 0 ? money(results.plan) : 'qo‘yilmagan'} />
                <Stat label="Sotildi" value={money(results.sold)} />
                <Stat label="Zakazlar" value={`${number(results.orders)} ta`} />
                <Stat label="Konversiya" value={pct(results.confirmed_of_month_leads, results.leads_month)} />
              </div>
              {progress != null && (
                <div>
                  <div className="flex justify-between text-xs text-subtle">
                    <span>Reja bajarilishi</span>
                    <b className="text-fg">{progress}%</b>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                    <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-line pt-3 text-sm">
                <span className="text-subtle">Mening oyligim:</span>
                <b className="text-lg">{money(results.pay.total)}</b>
                <span className="text-xs text-subtle">
                  {results.pay.percent}%: {money(results.pay.commission)} · bonus: {money(results.pay.bonus)} · keyingi{' '}
                  {money(results.pay.bonus_amount)} gacha {money(results.pay.to_next_bonus)}
                </span>
              </div>
            </div>
          </Card>
        ) : (
          <Card className="lg:col-span-2">
            <CardTitle>Reyting</CardTitle>
            <p className="px-5 pb-5 text-sm text-subtle">
              Operatorlar reytingi Dashboard’da.{' '}
              <Link href="/?tab=reyting" className="font-semibold text-primary hover:underline">
                Reytingni ochish →
              </Link>
            </p>
          </Card>
        )}
      </div>

      {places && (
        <Card>
          <CardTitle
            action={
              <Link href="/?tab=reyting" className="text-sm font-semibold text-primary hover:underline">
                Reytingni ko‘rish →
              </Link>
            }
          >
            <span className="flex items-center gap-2">
              <Trophy className="size-4 text-warning" aria-hidden /> Reytingdagi o‘rnim
            </span>
          </CardTitle>
          <div className="grid grid-cols-1 gap-2.5 px-5 pb-5 sm:grid-cols-2">
            {(
              [
                ['Bugun', places.day],
                ['Shu oy', places.month],
              ] as const
            ).map(([label, p]) => (
              <div key={label} className="flex items-center gap-3 rounded-xl border border-line bg-muted px-4 py-3">
                {p ? <PlaceBadge place={p.place} /> : null}
                <div>
                  <div className="text-xs text-subtle">{label}</div>
                  <div className="font-bold">
                    {p ? `${p.place}-o‘rin (${p.of} ta operatordan) · ${p.orders} ta zakaz` : 'Reytingda yo‘q'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3 [&>*]:min-w-0">
        <Card className="lg:col-span-2">
          <CardTitle>Mahsulotlar va narxlar</CardTitle>
          <div className="grid gap-4 px-5 pb-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="font-semibold">{p.name}</span>
                  <span className="whitespace-nowrap text-subtle">{p.price > 0 ? money(p.price) : '—'}</span>
                </li>
              ))}
            </ul>
            {prices && (
              <div className="h-fit overflow-hidden rounded-xl border border-line">
                <table className="w-full text-sm">
                  <caption className="sr-only">Soniga qarab narx</caption>
                  <thead className="bg-muted text-left text-xs text-subtle">
                    <tr>
                      <th className="px-2.5 py-2 font-semibold">Soni</th>
                      {PRICE_FORMATS.map((f) => (
                        <th key={f} className="px-2.5 py-2 text-right font-semibold">
                          {PRICE_LABEL[f]}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {[...PRICE_QTY, null].map((q, i) => (
                      <tr key={q} className="border-t border-line">
                        <td className="px-2.5 py-2 whitespace-nowrap">
                          {q ? `${q} dona` : `${PRICE_QTY.at(-1)! + 1}+, har biri`}
                        </td>
                        {PRICE_FORMATS.map((f) => (
                          <td key={f} className="px-2.5 py-2 text-right font-semibold whitespace-nowrap tabular-nums">
                            {number(q ? prices[f].totals[i] : prices[f].above)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="border-t border-line px-3 py-2 text-xs text-subtle">
                  Jami narx, so‘m. Har xil mahsulotlar donasi birga sanaladi.
                </p>
              </div>
            )}
          </div>
        </Card>
        <ProfileSettings />
      </div>
    </>
  );
}
