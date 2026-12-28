import { buildSpendTemplate } from '@/features/ads/spend-xlsx';
import { db, getMe } from '@/lib/auth';

/** B4.6: empty file for the ad spend, with the list of the ad sources. */
export async function GET() {
  const me = await getMe();
  if (!me) return new Response('Kirish kerak', { status: 401 });
  if (me.role !== 'admin') return new Response('Faqat admin uchun', { status: 403 });
  const sources = await db(me, (tx) =>
    tx.q<{ name: string }>(
      `select name from public.sources where is_active and public_key not like 'internal-%' order by created_at, name`,
    ),
  );
  return new Response((await buildSpendTemplate(sources.map((s) => s.name))) as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="ajr-reklama-shablon.xlsx"',
    },
  });
}
