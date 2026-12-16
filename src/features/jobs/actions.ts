'use server';
import { revalidatePath } from 'next/cache';
import { db, requireMe } from '@/lib/auth';

/** Admin: put a failed background job back in the queue. */
export async function retryJob(form: FormData) {
  const me = await requireMe(['admin']);
  const id = String(form.get('id') ?? '');
  if (!/^\d{1,18}$/.test(id)) return;
  await db(me, (tx) => tx.q('select public.outbox_retry($1)', [id]));
  revalidatePath('/sozlamalar/fon');
}
