import { buildTemplate } from '@/features/excel/xlsx';
import { getMe } from '@/lib/auth';

/** Empty import template with one sample row and a help sheet. */
export async function GET() {
  const me = await getMe();
  if (!me) return new Response('Kirish kerak', { status: 401 });
  return new Response((await buildTemplate()) as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': 'attachment; filename="ajr-import-shablon.xlsx"',
    },
  });
}
