import Link from 'next/link';
import { Notice, PageHeader } from '@/components/ui';
import { db, requireAdminAal2 } from '@/lib/auth';
import { Settings, type SettingsData } from './settings-client';

export const metadata = { title: 'Sozlamalar' };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const me = await requireAdminAal2();
  const sp = await searchParams;
  const data = await db(me, async (tx) => ({
    profiles: await tx.q<SettingsData['profiles'][number]>(
      `select p.id, p.full_name, p.phone_e164, p.role::text, p.room_id, p.shift::text, p.is_active, p.must_change_password, p.work_status::text
       from public.profiles p order by p.is_active desc, p.role, p.full_name`,
    ),
    rooms: await tx.q<SettingsData['rooms'][number]>('select id, name, manager_id, lead_cost, is_pilot, is_active from public.rooms order by name'),
    sources: await tx.q<SettingsData['sources'][number]>('select id, name, kind::text, public_key, room_id, is_active from public.sources order by created_at'),
    products: await tx.q<SettingsData['products'][number]>('select * from public.products order by sort'),
    reasons: await tx.q<SettingsData['reasons'][number]>('select id, name, requires_note, sort, is_active from public.refuse_reasons order by sort'),
    // S21: plans for this and next month (one row per active operator and month).
    plans: await tx.q<SettingsData['plans'][number]>(
      `with m as (select date_trunc('month', now() at time zone 'Asia/Tashkent')::date as month
                  union all select (date_trunc('month', now() at time zone 'Asia/Tashkent') + interval '1 month')::date)
       select p.id as profile_id, p.full_name, r.name as room_name, m.month::text as month, pl.orders_target, pl.sum_target
       from public.profiles p cross join m left join public.rooms r on r.id = p.room_id
       left join public.operator_plans pl on pl.profile_id = p.id and pl.month = m.month
       where p.role = 'operator' and p.is_active order by r.name, p.full_name`,
    ),
    months: (
      await tx.q<{ m: string }>(
        `select date_trunc('month', now() at time zone 'Asia/Tashkent')::date::text as m
         union all select (date_trunc('month', now() at time zone 'Asia/Tashkent') + interval '1 month')::date::text order by 1`,
      )
    ).map((r) => r.m),
    script: await tx.q<SettingsData['script'][number]>('select id, title, body, sort, is_active from public.call_script_steps order by sort, created_at'),
    tags: await tx.q<SettingsData['tags'][number]>('select id, name, color, is_active from public.tags order by sort, name'),
    settings: Object.fromEntries((await tx.q<{ key: string; value: unknown }>('select key, value from public.app_settings')).map((r) => [r.key, r.value])),
    audit: await tx.q<SettingsData['audit'][number]>(
      `select a.created_at, a.action, a.entity, a.meta, p.full_name as actor from public.audit_log a
       left join public.profiles p on p.id = a.actor_id order by a.created_at desc limit 100`,
    ),
  }));
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Sozlamalar" subtitle="Faqat admin. Har bir o‘zgarish audit jurnaliga yoziladi." />
      {!me.mfa_enabled && (
        <Notice tone="warn">
          2 bosqichli kirish yoqilmagan. Haqiqiy bazada sozlamalar va eksport usiz ochilmaydi.{' '}
          <Link href="/mfa" className="font-semibold underline">
            Hozir yoqish
          </Link>
        </Notice>
      )}
      <Settings data={data as SettingsData} tab={sp.bolim ?? 'xodimlar'} />
    </div>
  );
}
