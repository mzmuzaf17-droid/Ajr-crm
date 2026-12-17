import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { RefSync } from '@/components/ref-sync';
import { loadNotifications } from '@/features/notifications/queries';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { ALL_ROLES, syncRefData, type LossReason } from '@/lib/labels';
import { SIDEBAR_COOKIE, SIDEBAR_PINNED } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe(ALL_ROLES);
  const store = await cookies();
  const { products, sources, sipExt, notifications, ref } = await db(me, async (tx) => {
    const [products, sources, [u], notifications, stages, reasons] = await Promise.all([
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ id: string; name: string }>(
        `select id, name from public.sources where is_active order by (kind <> 'manual'), created_at`,
      ),
      tx.q<{ sip_ext: string | null }>('select sip_ext from public.users where id = $1', [me.id]),
      loadNotifications(tx),
      tx.q<{ code: string; name: string; is_active: boolean }>(
        'select code, name, is_active from public.funnel_stages order by sort',
      ),
      tx.q<LossReason>('select id, name, code from public.loss_reasons where is_active order by sort, name'),
    ]);
    return { products, sources, sipExt: u?.sip_ext ?? null, notifications, ref: { stages, reasons } };
  });
  syncRefData(ref);
  return (
    <>
      <RefSync {...ref} />
      <AppShell
        me={me}
        demo={isDemo}
        products={products}
        sources={sources}
        sipExt={sipExt}
        notifications={notifications}
        pinned={store.get(SIDEBAR_COOKIE)?.value === SIDEBAR_PINNED}
      >
        {children}
      </AppShell>
    </>
  );
}
