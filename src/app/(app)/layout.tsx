import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { ClaimRulesProvider } from '@/features/claims/claim-warning';
import type { ClaimRule } from '@/features/claims/match';
import { myChat } from '@/features/leads/queries';
import { loadNotifications } from '@/features/notifications/queries';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { SIDEBAR_COOKIE, SIDEBAR_PINNED } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const store = await cookies();
  const { products, sources, sipExt, notifications, chat, claims } = await db(me, async (tx) => {
    const [products, sources, [u], notifications, chat, claims] = await Promise.all([
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ id: string; name: string }>(
        `select id, name from public.sources where is_active order by (kind <> 'manual'), created_at`,
      ),
      tx.q<{ sip_ext: string | null }>('select sip_ext from public.users where id = $1', [me.id]),
      loadNotifications(tx),
      myChat(tx),
      // B3.2: forbidden promises, checked while a note is typed.
      tx.q<ClaimRule>('select phrase, hint, exceptions from public.claim_rules order by created_at, phrase'),
    ]);
    return { products, sources, sipExt: u?.sip_ext ?? null, notifications, chat, claims };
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
      <ClaimRulesProvider rules={claims}>{children}</ClaimRulesProvider>
    </AppShell>
  );
}
