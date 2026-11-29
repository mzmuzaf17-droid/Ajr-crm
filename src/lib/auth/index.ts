import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { asUser } from '@/lib/db';
import { SESSION_COOKIE, verifySession } from './token';

export type Role = 'operator' | 'manager' | 'director' | 'admin';

export interface Me {
  id: string;
  full_name: string;
  role: Role;
  room_id: string | null;
  room_name: string | null;
  shift: 'morning' | 'evening' | null;
  work_status: 'working' | 'day_closed';
  theme: 'light' | 'dark' | 'system';
  must_change_password: boolean;
}

export const getMe = cache(async (): Promise<Me | null> => {
  const store = await cookies();
  const uid = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!uid) return null;
  const [row] = await asUser(uid, (tx) => tx.q<{ me: Me | null }>('select public.me() as me'));
  return row?.me ?? null;
});

export async function requireMe(roles?: Role[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  if (me.must_change_password) redirect('/parol');
  if (roles && !roles.includes(me.role)) redirect(homeFor(me.role));
  return me;
}

export function homeFor(role: Role): string {
  switch (role) {
    case 'operator':
      return '/mijozlar';
    case 'manager':
      return '/xona';
    case 'director':
      return '/hisobot';
    default:
      return '/lidlar';
  }
}

/** Run SQL as the signed-in user (RLS applies). */
export async function db<T>(me: Me, fn: Parameters<typeof asUser<T>>[1]): Promise<T> {
  return asUser(me.id, fn);
}
