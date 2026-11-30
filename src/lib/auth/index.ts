import 'server-only';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { asUser, isDemo } from '@/lib/db';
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
  /** Session assurance level: 2 after the TOTP code. */
  aal: 1 | 2;
  mfa_enabled: boolean;
}

export const getMe = cache(async (): Promise<Me | null> => {
  const store = await cookies();
  const session = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  const [row] = await asUser(session.uid, (tx) =>
    tx.q<{ me: Omit<Me, 'aal' | 'mfa_enabled'> | null; mfa: boolean; valid: boolean }>(
      'select public.me() as me, public.mfa_enabled() as mfa, public.session_valid(to_timestamp($1)) as valid',
      [session.iat],
    ),
  );
  // Inactive user, or the password changed after this session was issued (spec 9.8).
  if (!row?.me || !row.valid) return null;
  return { ...row.me, aal: session.aal, mfa_enabled: row.mfa };
});

export async function requireMe(roles?: Role[]): Promise<Me> {
  const me = await getMe();
  if (!me) redirect('/kirish');
  if (me.must_change_password) redirect('/parol');
  if (roles && !roles.includes(me.role)) redirect(homeFor(me.role));
  return me;
}

/**
 * Settings and export need the two-step login (spec 9.8, AC-63).
 * The demo database (fake data) only asks for it when the admin has turned it on.
 */
export function needsSecondStep(me: Me): boolean {
  if (me.role !== 'admin' || me.aal === 2) return false;
  return me.mfa_enabled || !isDemo;
}

export async function requireAdminAal2(): Promise<Me> {
  const me = await requireMe(['admin']);
  if (needsSecondStep(me)) redirect(me.mfa_enabled ? '/kirish/kod' : '/mfa');
  return me;
}

export function homeFor(role: Role): string {
  switch (role) {
    case 'operator':
      return '/'; // Bosh sahifa (S23, AC-150)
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
