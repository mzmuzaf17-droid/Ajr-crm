'use server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { STAFF_ROLES } from '@/lib/labels';
import { normalizePhone } from '@/lib/phone';

/** My own phone; an empty field clears it. */
export async function savePhone(raw: string) {
  const me = await requireMe(STAFF_ROLES);
  const text = z.string().max(40).parse(raw).trim();
  const phone = normalizePhone(text);
  if (text && !phone) return { ok: false as const, error: 'Telefon raqamini to‘liq yozing. Masalan: 90 123 45 67' };
  return run(async () => {
    await db(me, (tx) => tx.q('select public.set_my_phone($1)', [phone]));
  }, ['/profil']);
}

/** My photo: a small JPEG in base64, made in the browser; null takes it away. */
export async function savePhoto(jpeg: string | null) {
  const me = await requireMe(STAFF_ROLES);
  const body = z.string().max(300_000).nullable().safeParse(jpeg);
  if (!body.success) return { ok: false as const, error: 'Rasm juda katta. Boshqa rasm tanlang' };
  return run(async () => {
    await db(me, (tx) => tx.q('select public.set_my_photo($1)', [body.data]));
    // The side panel shows it on every page.
    revalidatePath('/', 'layout');
  });
}
