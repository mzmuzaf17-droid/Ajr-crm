'use server';

import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { isDemo } from '@/lib/db';
import { AVATAR_MAX_BYTES, normalizeAvatar } from './avatar-image';

const PATHS = ['/profil'];

export async function saveProfileAvatar(form: FormData) {
  const me = await requireMe();
  const file = form.get('photo');
  if (!(file instanceof File) || !file.size || file.size > AVATAR_MAX_BYTES) {
    return { ok: false as const, error: '3 MB gacha JPG, PNG yoki WebP rasm tanlang.' };
  }
  const photo = await normalizeAvatar(Buffer.from(await file.arrayBuffer()));
  if (!photo) return { ok: false as const, error: 'Rasmni ochib bo‘lmadi. JPG, PNG yoki WebP fayl tanlang.' };
  if (isDemo) return { ok: true as const, data: photo };
  return run(async () => {
    await db(me, (tx) =>
      tx.q(
        'insert into public.profile_avatars(user_id, image_base64) values ($1, $2) on conflict (user_id) do update set image_base64 = excluded.image_base64',
        [me.id, photo],
      ),
    );
    return photo;
  }, PATHS);
}

export async function removeProfileAvatar() {
  const me = await requireMe();
  if (isDemo) return { ok: true as const };
  return run(() => db(me, (tx) => tx.q('delete from public.profile_avatars where user_id = $1', [me.id])), PATHS);
}
