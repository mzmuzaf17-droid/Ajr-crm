import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { asUser } from '@/lib/db';
import type { Role } from '@/lib/labels';
import { SESSION_COOKIE, verifySession } from './token';

export type { Role } from '@/lib/labels';

export interface Me {
  id: string;
  login: string;
  full_name: string;
  role: Role;
  must_change_password: boolean;
  room_id: string | null;
  room_name: string | null;
}

export const getMe = cache(async (): Promise<Me | null> => {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const [row] = await asUser(session.uid, (tx) =>
    tx.q<{ me: Me | null }>('select public.session_me($1) as me', [session.iat]),
  );
  return row?.me ?? null;
});

/** Where a person starts; the logistics has a page of its own. */
export const homeOf = (role: Role) => (role === 'logistics' ? '/zakazlar' : '/');
const DESK: Role[] = ['operator', 'rop', 'admin'];

/** The signed-in person. Without `roles` a page or an action is open to everybody but the logistics. */
export async function requireMe(roles: Role[] = DESK): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  if (me.must_change_password) redirect('/parol');
  if (!roles.includes(me.role)) redirect(homeOf(me.role));
  return me;
}

/** Run SQL as the signed-in user (RLS applies). */
export async function db<T>(me: Me, fn: Parameters<typeof asUser<T>>[1]): Promise<T> {
  return asUser(me.id, fn);
}
