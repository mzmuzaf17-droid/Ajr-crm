import { beforeAll, expect, it } from 'vitest';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import type { Driver } from '@/lib/db/driver';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

it('allows only the owner to see, modify, and delete their photo', async () => {
  const b64 = 'abcdefghijklmnopqrst';
  await db.tx((tx) =>
    tx.q('insert into public.profile_avatars(user_id, image_base64) values ($1, $2)', [U.operator2, b64]),
  );
  await asUser(db, U.operator, async (tx) => {
    expect(await tx.q('select * from public.profile_avatars')).toEqual([]);
    expect(await tx.q('delete from public.profile_avatars where user_id=$1 returning user_id', [U.operator2])).toEqual(
      [],
    );
    expect(
      await tx.q('update public.profile_avatars set image_base64=$2 where user_id=$1 returning user_id', [
        U.operator2,
        b64,
      ]),
    ).toEqual([]);
    await tx.q('insert into public.profile_avatars(user_id, image_base64) values ($1,$2)', [U.operator, b64]);
    expect(await tx.q('select user_id from public.profile_avatars')).toEqual([{ user_id: U.operator }]);
    await tx.q('delete from public.profile_avatars where user_id=$1', [U.operator]);
    expect(await tx.q('select * from public.profile_avatars')).toEqual([]);
  });
  await asUser(db, U.operator, async (tx) => {
    await expect(
      tx.q('insert into public.profile_avatars(user_id, image_base64) values ($1,$2)', [U.rop, b64]),
    ).rejects.toThrow(/row-level security/);
  });
});
