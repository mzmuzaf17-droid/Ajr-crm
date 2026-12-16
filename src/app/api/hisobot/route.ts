import { buildSalary } from '@/features/excel/xlsx';
import { loadSalary, parseMonth, REPORT_ROLES } from '@/features/reports/salary';
import { getMe } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Excel of the salary report for a month (?oy=YYYY-MM): admin, ROP (own room), accountant. */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me || me.must_change_password) return new Response('Kirish kerak', { status: 401 });
  if (!REPORT_ROLES.includes(me.role) || !me.perms.includes('reports'))
    return new Response('Hisobot uchun ruxsat yo‘q', { status: 403 });
  const month = parseMonth(new URL(req.url).searchParams.get('oy'));
  const body = await buildSalary(await loadSalary(me, month));
  return new Response(body as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="oylik-${month}.xlsx"`,
      'cache-control': 'no-store',
    },
  });
}
