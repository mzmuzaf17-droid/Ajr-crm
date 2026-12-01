import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { loadNotifications } from '@/features/notifications/queries';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { SIDEBAR_COOKIE } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const store = await cookies();
  const { products, sipExt, notifications } = await db(me, async (tx) => {
    const [products, [u], notifications] = await Promise.all([
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ sip_ext: string | null }>('select sip_ext from public.users where id = $1', [me.id]),
      loadNotifications(tx),
    ]);
    return { products, sipExt: u?.sip_ext ?? null, notifications };
  });
  return (
    <AppShell
      me={me}
      demo={isDemo}
      products={products}
      sipExt={sipExt}
      notifications={notifications}
      collapsed={store.get(SIDEBAR_COOKIE)?.value === '1'}
    >
      {children}
    </AppShell>
  );
}
