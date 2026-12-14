import { buildExport, type ExportRow } from '@/features/excel/xlsx';
import { parseFilter, where } from '@/features/leads/queries';
import { db, getMe } from '@/lib/auth';
import { localDateISO } from '@/lib/format';

export const dynamic = 'force-dynamic';
const MAX = 20000;

/** Excel export of the leads list under the current filter (ROP / admin; logged; no questionnaire). */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me || me.must_change_password) return new Response('Kirish kerak', { status: 401 });
  if (me.role !== 'rop' && me.role !== 'admin')
    return new Response('Eksport faqat ROP va admin uchun', { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const pipeline = sp.oqim === 'baza' ? 'baza' : 'lidlar';
  const f = { ...parseFilter(sp), pipeline } as const;
  const rows = await db(me, async (tx) => {
    const params: unknown[] = [];
    const w = where(f, params);
    const rows = await tx.q<ExportRow>(
      `select full_name, phone_e164, product_name, region, address, created_at, stage, source_name, owner_name, order_total, lost_reason, loss_reason_name
       from public.v_leads ${w} order by created_at desc limit ${MAX}`,
      params,
    );
    await tx.q('select public.log_export($1, $2)', [f, rows.length]);
    return rows;
  });
  const body = await buildExport(rows);
  return new Response(body as ArrayBuffer, {
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${pipeline}-${localDateISO()}.xlsx"`,
      'cache-control': 'no-store',
    },
  });
}
