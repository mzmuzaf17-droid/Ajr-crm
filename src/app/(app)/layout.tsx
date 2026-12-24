import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { myChat } from '@/features/leads/queries';
import { loadNotifications } from '@/features/notifications/queries';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { SIDEBAR_COOKIE, SIDEBAR_PINNED } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const store = await cookies();
  const { products, sources, sipExt, notifications, chat } = await db(me, async (tx) => {
    const [products, sources, [u], notifications, chat] = await Promise.all([
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ id: string; name: string }>(
        `select id, name from public.sources where is_active order by (kind <> 'manual'), created_at`,
      ),
      tx.q<{ sip_ext: string | null }>('select sip_ext from public.users where id = $1', [me.id]),
      loadNotifications(tx),
      myChat(tx),
    ]);
    return { products, sources, sipExt: u?.sip_ext ?? null, notifications, chat };
  });
  return (
    <AppShell
      me={me}
      demo={isDemo}
      products={products}
      sources={sources}
      sipExt={sipExt}
      notifications={notifications}
      chat={chat}
      pinned={store.get(SIDEBAR_COOKIE)?.value === SIDEBAR_PINNED}
    >
      {children}
    </AppShell>
  );
}
