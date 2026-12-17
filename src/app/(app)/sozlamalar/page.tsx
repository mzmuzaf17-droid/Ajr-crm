import { headers } from 'next/headers';
import { LinkButton, PageHeader } from '@/components/ui';
import { db, requireMe } from '@/lib/auth';
import { SettingsClient, type SettingsData } from './settings-client';

export const metadata = { title: 'Sozlamalar' };

export default async function SettingsPage() {
  const me = await requireMe(['admin']);
  const data = await db(me, async (tx): Promise<Omit<SettingsData, 'baseUrl' | 'meId'>> => {
    const users = await tx.q<SettingsData['users'][number]>(
      `select u.id, u.login, u.full_name, u.role, u.is_active, u.room_id, r.name as room_name, u.sip_ext, u.telegram_chat_id
       from public.users u left join public.rooms r on r.id = u.room_id order by r.name nulls first, u.role desc, u.full_name`,
    );
    const rooms = await tx.q<SettingsData['rooms'][number]>(
      'select id, name, is_active, assign_mode from public.rooms order by name',
    );
    const products = await tx.q<SettingsData['products'][number]>(
      'select id, name, price, is_active, sort from public.products order by sort, name',
    );
    const stages = await tx.q<SettingsData['stages'][number]>(
      `select code, name, sort, is_active from public.funnel_stages where is_active or code like 's\\_%' order by sort`,
    );
    const reasons = await tx.q<SettingsData['reasons'][number]>(
      'select id, name, sort, is_active from public.loss_reasons order by sort, name',
    );
    const sources = await tx.q<SettingsData['sources'][number]>(
      `select id, name, kind, public_key, is_active from public.sources where kind <> 'manual' and public_key not like 'internal-%' order by created_at`,
    );
    const fields = await tx.q<SettingsData['fields'][number]>(
      'select id, code, label, kind, options, is_secret, is_active from public.field_defs order by sort, label',
    );
    const perms = await tx.q<SettingsData['perms'][number]>(
      'select role, perm, allowed from public.role_perms order by role, perm',
    );
    const webhooks = await tx.q<SettingsData['webhooks'][number]>('select * from public.admin_webhooks()');
    const rules = await tx.q<SettingsData['rules'][number]>(
      'select id, to_stage, task_kind, due_hours, title, is_active from public.automation_rules order by created_at',
    );
    const apiKeys = await tx.q<SettingsData['apiKeys'][number]>(
      'select id, name, user_name, last_used_at::text from public.admin_api_keys()',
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
      stages,
      reasons,
      sources,
      fields,
      perms,
      webhooks,
      rules,
      apiKeys,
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
        subtitle="Xonalar, foydalanuvchilar, mahsulotlar, lid manbalari, telefoniya va oylik qoidasi"
        actions={
          <LinkButton variant="outline" href="/sozlamalar/fon">
            Fon ishlari
          </LinkButton>
        }
      />
      <SettingsClient data={{ ...data, baseUrl: `${proto}://${host}`, meId: me.id }} />
    </>
  );
}
