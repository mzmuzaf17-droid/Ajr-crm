import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { ClaimRulesProvider } from '@/features/claims/claim-warning';
import type { ClaimRule } from '@/features/claims/match';
import { myChat } from '@/features/leads/queries';
import { loadNews } from '@/features/notifications/queries';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { parseRecent, RECENT_COOKIE, SIDEBAR_COOKIE, SIDEBAR_FOLDED } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe();
  const store = await cookies();
  const recent = parseRecent(store.get(RECENT_COOKIE)?.value, me.id);
  const { products, sources, work, messages, claims } = await db(me, async (tx) => {
    const [products, sources, [work], news, threads, claims] = await Promise.all([
      tx.q<{ id: string; name: string; price: number }>(
        'select id, name, price from public.products where is_active order by sort, name',
      ),
      tx.q<{ id: string; name: string }>(
        `select id, name from public.sources where is_active order by (kind <> 'manual'), created_at`,
      ),
      tx.q<{ sip_ext: string | null; room: string | null }>(
        'select u.sip_ext, r.name as room from public.users u left join public.rooms r on r.id = u.room_id where u.id = $1',
        [me.id],
      ),
      loadNews(tx, me, recent),
      myChat(tx),
      // B3.2: forbidden promises, checked while a note is typed.
      tx.q<ClaimRule>('select phrase, hint, exceptions from public.claim_rules order by created_at, phrase'),
    ]);
    return { products, sources, work, messages: { news, threads }, claims };
  });
  return (
    <AppShell
      me={{
        id: me.id,
        role: me.role,
        full_name: me.full_name,
        room: work?.room ?? null,
        sipExt: work?.sip_ext ?? null,
      }}
      demo={isDemo}
      products={products}
      sources={sources}
      messages={messages}
      folded={store.get(SIDEBAR_COOKIE)?.value === SIDEBAR_FOLDED}
    >
      <ClaimRulesProvider rules={claims}>{children}</ClaimRulesProvider>
    </AppShell>
  );
}
