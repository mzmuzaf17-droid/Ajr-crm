import { headers } from 'next/headers';
import { PageHeader } from '@/components/ui';
import { priceTable, salesScripts } from '@/features/leads/queries';
import { db, requireMe } from '@/lib/auth';
import { SettingsClient, type SettingsData } from './settings-client';

export const metadata = { title: 'Sozlamalar' };

export default async function SettingsPage() {
  const me = await requireMe(['admin']);
  const data = await db(me, async (tx): Promise<Omit<SettingsData, 'baseUrl' | 'meId'>> => {
    const users = await tx.q<SettingsData['users'][number]>(
      `select u.id, u.login, u.full_name, u.role, u.is_active, u.room_id, r.name as room_name, u.sip_ext
       from public.users u left join public.rooms r on r.id = u.room_id order by r.name nulls first, u.role desc, u.full_name`,
    );
    const rooms = await tx.q<SettingsData['rooms'][number]>(
      `select id, name, is_active, id = (select id from public.rooms where is_active order by created_at limit 1) as is_first
       from public.rooms order by name`,
    );
    const products = await tx.q<SettingsData['products'][number]>(
      'select id, name, price, is_active, sort, course_days from public.products order by sort, name',
    );
    const cautions = await tx.q<SettingsData['cautions'][number]>(
      'select product_id, pregnancy, chronic, allergy, min_age, max_age, age_note from public.product_cautions',
    );
    const claims = await tx.q<SettingsData['claims'][number]>(
      'select id, phrase, hint, exceptions from public.claim_rules order by created_at, phrase',
    );
    const objections = await tx.q<SettingsData['objections'][number]>(
      'select id, product_id, question, answer, sort from public.product_objections order by sort, created_at',
    );
    const couriers = await tx.q<SettingsData['couriers'][number]>(
      'select id, full_name, phone, is_active from public.couriers order by is_active desc, full_name',
    );
    const sources = await tx.q<SettingsData['sources'][number]>(
      `select id, name, kind, public_key, is_active, room_id from public.sources where kind <> 'manual' and public_key not like 'internal-%' order by created_at`,
    );
    const settings = await tx.q<{ key: string; value: number }>(
      `select key, (value #>> '{}')::numeric as value from public.settings where jsonb_typeof(value) = 'number'`,
    );
    const [tel] = await tx.q<{
      dial: SettingsData['telephony']['dial'];
      status: Omit<SettingsData['telephony'], 'dial'>;
    }>(
      `select coalesce((select value from public.settings where key = 'telephony'), '{"scheme":"sip","format":"plus"}') as dial,
         public.telephony_status() as status`,
    );
    return {
      users,
      rooms,
      products,
      cautions,
      claims,
      objections,
      couriers,
      sources,
      scripts: await salesScripts(tx),
      prices: await priceTable(tx),
      settings: Object.fromEntries(settings.map((s) => [s.key, Number(s.value)])),
      telephony: { dial: tel!.dial, ...tel!.status },
    };
  });
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return (
    <>
      <PageHeader
        title="Sozlamalar"
        subtitle="Xonalar, foydalanuvchilar, mahsulotlar, e’tirozlar, kuryerlar, kasallik skriptlari, lid manbalari, telefoniya va oylik qoidasi"
      />
      <SettingsClient data={{ ...data, baseUrl: `${proto}://${host}`, meId: me.id }} />
    </>
  );
}
