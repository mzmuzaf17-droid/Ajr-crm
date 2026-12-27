import { db, getMe } from '@/lib/auth';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** A photo of a person I may see (RLS of user_photos). The table holds only JPEG files. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getMe();
  if (!me || me.must_change_password) return new Response('Kirish kerak', { status: 401 });
  const { id } = await params;
  const [row] = UUID.test(id)
    ? await db(me, (tx) =>
        tx.q<{ body: string }>(`select encode(body, 'base64') as body from public.user_photos where user_id = $1`, [
          id,
        ]),
      )
    : [];
  if (!row) return new Response('Rasm yo‘q', { status: 404 });
  return new Response(Buffer.from(row.body, 'base64'), {
    headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=31536000, immutable' },
  });
}
