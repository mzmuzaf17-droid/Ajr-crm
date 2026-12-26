import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { myChat } from '@/features/leads/queries';
import { loadNews, NO_NEWS } from '@/features/notifications/queries';
import { db, getMe } from '@/lib/auth';
import { parseRecent, RECENT_COOKIE } from '@/lib/ui-prefs';

/** "Xabarlar" and the numbers of the side panel. The open pages ask for it now and then. */
export async function GET() {
  const me = await getMe();
  if (!me || me.must_change_password) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });
  if (me.role === 'logistics')
    return NextResponse.json({ threads: [], news: NO_NEWS }, { headers: { 'cache-control': 'no-store' } });
  const recent = parseRecent((await cookies()).get(RECENT_COOKIE)?.value, me.id);
  const [threads, news] = await db(me, (tx) => Promise.all([myChat(tx), loadNews(tx, me, recent)]));
  return NextResponse.json({ threads, news }, { headers: { 'cache-control': 'no-store' } });
}
