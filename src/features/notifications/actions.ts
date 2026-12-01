'use server';
import { db, requireMe } from '@/lib/auth';
import { loadNotifications } from './queries';

export async function getNotifications() {
  const me = await requireMe();
  return db(me, loadNotifications);
}
