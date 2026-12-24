import { NextResponse } from 'next/server';
import { myChat } from '@/features/leads/queries';
import { db, getMe } from '@/lib/auth';

/** "Chat": messages written for me on client cards. The open pages ask for it now and then. */
export async function GET() {
  const me = await getMe();
  if (!me || me.must_change_password) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });
  return NextResponse.json(await db(me, myChat), { headers: { 'cache-control': 'no-store' } });
}
