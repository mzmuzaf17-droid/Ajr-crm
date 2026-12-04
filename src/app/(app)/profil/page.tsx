import { Trophy } from 'lucide-react';
import Link from 'next/link';
import { Card, CardTitle, Notice, Stat } from '@/components/ui';
import { AvatarEditor } from '@/features/profile/avatar-editor';
import { loadRating } from '@/features/rating/queries';
import { PlaceBadge } from '@/features/rating/rating-table';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { date, money, number, pct } from '@/lib/format';
import { PRICE_HINT, ROLE_LABEL } from '@/lib/labels';
import { ProfileSettings } from './profile-settings';

export const metadata = { title: 'Profil' };

interface Info {
  login: string;
  sip_ext: string | null;
  created_at: Date;
  room_name: string | null;
  rop_name: string | null;
  image_base64: string | null;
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
  const me = await requireMe();
  const { parol } = await searchParams;
  const isOperator = me.role === 'operator';
  const { info, results, places, products } = await db(me, async (tx) => {
    const [[info], products] = await Promise.all([
      tx.q<Info>(
        `select u.login, u.sip_ext, u.created_at, r.name as room_name, a.image_base64,
           (select string_agg(x.full_name, ', ' order by x.full_name) from public.users x
            where x.room_id = u.room_id and x.role = 'rop' and x.is_active) as rop_name
         from public.users u left join public.rooms r on r.id = u.room_id
         left join public.profile_avatars a on a.user_id = u.id where u.id = $1`,
        [me.id],
      ),
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
    ]);
    if (!isOperator) return { info: info!, results: null, places: null, products };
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
    return { info: info!, results: r!, places: { day: at(day), month: at(month) }, products };
  });
  const progress = results && results.plan > 0 ? Math.min(100, Math.round((100 * results.sold) / results.plan)) : null;

  return (
    <>
      {parol === 'ok' && <Notice tone="success">Parol almashtirildi.</Notice>}

      <Card className="flex flex-wrap items-center gap-4 p-5">
        <AvatarEditor
          name={me.full_name}
          initial={isDemo ? null : info.image_base64}
          demoKey={isDemo ? me.id : undefined}
        />
        <div className="min-w-40 flex-1">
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
          <div className="grid gap-4 px-5 pb-5 md:grid-cols-2">
            <ul className="flex flex-col divide-y divide-line rounded-xl border border-line">
              {products.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
                  <span className="font-semibold">{p.name}</span>
                  <span className="whitespace-nowrap text-subtle">{p.price > 0 ? money(p.price) : '—'}</span>
                </li>
              ))}
            </ul>
            <div className="h-fit overflow-hidden rounded-xl border border-line">
              <table className="w-full text-sm">
                <caption className="sr-only">Soniga qarab narx</caption>
                <thead className="bg-muted text-left text-xs text-subtle">
                  <tr>
                    <th className="px-3 py-2 font-semibold">Soni</th>
                    <th className="px-3 py-2 text-right font-semibold">Narx</th>
                  </tr>
                </thead>
                <tbody>
                  {PRICE_HINT.map(([q, t]) => (
                    <tr key={q} className="border-t border-line">
                      <td className="px-3 py-2">{q}</td>
                      <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                        {money(t)}
                        {q.startsWith('6') && <span className="font-normal text-subtle"> donasi</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="border-t border-line px-3 py-2 text-xs text-subtle">
                Ma’lumot uchun: summa zakazda qo‘lda yoziladi.
              </p>
            </div>
          </div>
        </Card>
        <ProfileSettings />
      </div>
    </>
  );
}
