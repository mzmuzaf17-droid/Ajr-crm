import { cookies } from 'next/headers';
import { AppShell } from '@/components/app-shell';
import { ClaimRulesProvider } from '@/features/claims/claim-warning';
import type { ClaimRule } from '@/features/claims/match';
import { myChat } from '@/features/leads/queries';
import { loadNews, NO_NEWS } from '@/features/notifications/queries';
import { photoSrc } from '@/features/profile/photo';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { STAFF_ROLES } from '@/lib/labels';
import { parseRecent, RECENT_COOKIE, SIDEBAR_COOKIE, SIDEBAR_FOLDED } from '@/lib/ui-prefs';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireMe(STAFF_ROLES);
  const store = await cookies();
  const recent = parseRecent(store.get(RECENT_COOKIE)?.value, me.id);
  const { products, sources, work, messages, claims } = await db(me, async (tx) => {
    // B1.4: the logistics sees orders only, so nothing about leads is sent to its pages.
    const desk = me.role === 'logistics';
    const [products, sources, [work], news, threads, claims] = await Promise.all([
      desk
        ? []
        : tx.q<{ id: string; name: string; price: number }>(
            'select id, name, price from public.products where is_active order by sort, name',
          ),
      desk
        ? []
        : tx.q<{ id: string; name: string }>(
            `select id, name from public.sources where is_active order by (kind <> 'manual'), created_at`,
          ),
      tx.q<{ sip_ext: string | null; room: string | null; photo_at: Date | null }>(
        'select u.sip_ext, u.photo_at, r.name as room from public.users u left join public.rooms r on r.id = u.room_id where u.id = $1',
        [me.id],
      ),
      desk ? NO_NEWS : loadNews(tx, me, recent),
      desk ? [] : myChat(tx),
      // B3.2: forbidden promises, checked while a note is typed.
      desk
        ? []
        : tx.q<ClaimRule>('select phrase, hint, exceptions from public.claim_rules order by created_at, phrase'),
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
        photo: photoSrc(me.id, work?.photo_at),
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
