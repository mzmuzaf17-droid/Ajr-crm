'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';

export async function setWorkStatus(status: 'working' | 'day_closed') {
  const me = await requireMe();
  const s = z.enum(['working', 'day_closed']).parse(status);
  return run(() => db(me, (tx) => tx.q('select public.set_work_status($1)', [s])), ['/', '/mijozlar', '/xona']);
}

export async function saveTheme(theme: 'light' | 'dark' | 'system') {
  const me = await requireMe();
  const t = z.enum(['light', 'dark', 'system']).parse(theme);
  return run(() => db(me, (tx) => tx.q('select public.set_theme($1)', [t])));
}

export async function markNotificationsRead(ids: string[] | null) {
  const me = await requireMe();
  const parsed = z.array(z.uuid()).nullable().parse(ids);
  return run(() => db(me, (tx) => tx.q('select public.mark_notifications_read($1::uuid[])', [parsed])));
}
