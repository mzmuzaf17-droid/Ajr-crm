import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { asUser } from '@/lib/db';
import { homeFor, SALES_ROLES, type Role } from '@/lib/labels';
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
  /** rights from role_perms (public.me); SQL checks them again */
  perms: Perm[];
}

export type Perm = 'export' | 'import' | 'reports';

export const getMe = cache(async (): Promise<Me | null> => {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const [row] = await asUser(session.uid, (tx) => tx.q<{ me: Me | null }>('select public.me() as me'));
  return row?.me ?? null;
});

/** Signed-in user with one of `roles` (default: the lead-working roles); others go to their own home page. */
export async function requireMe(roles: Role[] = SALES_ROLES): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  if (me.must_change_password) redirect('/parol');
  if (!roles.includes(me.role)) redirect(homeFor(me.role));
  return me;
}

/** Like requireMe, and the role must still have the right (the admin can take it away). */
export async function requirePerm(perm: Perm, roles: Role[]): Promise<Me> {
  const me = await requireMe(roles);
  if (!me.perms.includes(perm)) redirect(homeFor(me.role));
  return me;
}

/** Run SQL as the signed-in user (RLS applies). */
export async function db<T>(me: Me, fn: Parameters<typeof asUser<T>>[1]): Promise<T> {
  return asUser(me.id, fn);
}
