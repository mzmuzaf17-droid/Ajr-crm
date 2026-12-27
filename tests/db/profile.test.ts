import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

/** U41: my own phone and photo in "Mening profilim". */

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64');
const phone = (tx: Tx, v: string | null) => tx.q('select public.set_my_phone($1)', [v]);
const photo = (tx: Tx, v: string | null) => tx.q('select public.set_my_photo($1)', [v]);
const mine = async (tx: Tx, id: string) =>
  (
    await tx.q<{ phone: string | null; photo_at: Date | null; body: string | null }>(
      `select u.phone, u.photo_at, encode(p.body, 'base64') as body
       from public.users u left join public.user_photos p on p.user_id = u.id where u.id = $1`,
      [id],
    )
  )[0]!;

describe('my profile', () => {
  it.each(['operator', 'rop', 'admin', 'logistics'] as const)('%s keeps own phone and photo, and clears them', (role) =>
    asUser(db, users[role], async (tx) => {
      await phone(tx, '+998901234567');
      await photo(tx, JPEG);
      const me = await mine(tx, users[role]);
      expect(me).toMatchObject({ phone: '+998901234567', body: JPEG });
      expect(me.photo_at).toBeInstanceOf(Date);
      await phone(tx, null);
      await photo(tx, null);
      expect(await mine(tx, users[role])).toEqual({ phone: null, photo_at: null, body: null });
    }),
  );

  it('changes nobody else', () =>
    asUser(db, users.operator, async (tx) => {
      await phone(tx, '+998901234567');
      const n = await tx.q<{ n: number }>('select count(*)::int as n from public.users where phone is not null');
      expect(n[0]!.n).toBe(1);
    }));

  it.each(['901234567', '+99890123456', 'salom'])('refuses the phone %s', (v) =>
    expect(asUser(db, users.operator, (tx) => phone(tx, v))).rejects.toThrow('BAD_PHONE'),
  );

  it.each([
    ['a file that is not a JPEG', Buffer.from('<svg onload=alert(1)>').toString('base64')],
    ['a broken text', '%%%'],
    ['an empty file', ''],
    [
      'a file over 200 KB',
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200 * 1024)]).toString('base64'),
    ],
  ])('refuses %s', (_name, v) => expect(asUser(db, users.operator, (tx) => photo(tx, v))).rejects.toThrow('BAD_PHOTO'));

  it('the tables are not written past the functions', async () => {
    await expect(
      asUser(db, users.operator, (tx) => tx.q(`update public.users set phone = '+998901234567'`)),
    ).rejects.toThrow('permission denied');
    await expect(
      asUser(db, users.operator, (tx) =>
        tx.q(`insert into public.user_photos (user_id, body) values ($1, '\\xffd8ff')`, [users.operator]),
      ),
    ).rejects.toThrow('permission denied');
  });

  it('a photo is seen only by those who see the person', async () => {
    // One transaction, three people: the operator saves, a room mate's ROP sees it, another room does not.
    const sees = async (tx: Tx, id: string) => {
      await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: id })]);
      return (await tx.q('select 1 from public.user_photos')).length;
    };
    await asUser(db, users.operator, async (tx) => {
      await photo(tx, JPEG);
      expect(await sees(tx, users.rop)).toBe(1);
      expect(await sees(tx, users.logistics)).toBe(0);
      expect(await sees(tx, '00000000-0000-4000-8000-00000000dead')).toBe(0);
    });
  });
});
