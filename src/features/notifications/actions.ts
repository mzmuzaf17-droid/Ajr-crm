'use server';
import { db, requireMe } from '@/lib/auth';

/** "Hammasi o‘qildi": my messages are read, the new leads so far are seen (their stage does not change). */
export async function markMessagesRead() {
  const me = await requireMe();
  await db(me, (tx) => tx.q('select public.mark_messages_read()'));
}
