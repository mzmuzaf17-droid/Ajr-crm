import { headers } from 'next/headers';
import { PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { SettingsClient, type SettingsData } from './settings-client';

export const metadata = { title: 'Sozlamalar' };

export default async function SettingsPage() {
  const me = await requireMe(['admin']);
  const data = await db(me, async (tx): Promise<Omit<SettingsData, 'baseUrl' | 'meId'>> => {
    const users = await tx.q<SettingsData['users'][number]>(
      'select id, login, full_name, role, is_active from public.users order by role desc, full_name',
    );
    const products = await tx.q<SettingsData['products'][number]>(
      'select id, name, price, is_active, sort from public.products order by sort, name',
    );
    const sources = await tx.q<SettingsData['sources'][number]>(
      `select id, name, kind, public_key, is_active from public.sources where kind <> 'manual' order by created_at`,
    );
    const settings = await tx.q<{ key: string; value: number }>(
      `select key, (value #>> '{}')::numeric as value from public.settings where jsonb_typeof(value) = 'number'`,
    );
    return { users, products, sources, settings: Object.fromEntries(settings.map((s) => [s.key, Number(s.value)])) };
  });
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const proto = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return (
    <>
      <PageHeader title="Sozlamalar" subtitle="Foydalanuvchilar, mahsulotlar, lid manbalari va oylik qoidasi" />
      <SettingsClient data={{ ...data, baseUrl: `${proto}://${host}`, meId: me.id }} />
    </>
  );
}
