import { NextResponse } from 'next/server';
import { filterSql, parseFilter } from '@/features/leads/filters';
import { db, getMe, needsSecondStep } from '@/lib/auth';

export const dynamic = 'force-dynamic';

function csv(v: unknown): string {
  const s = v === null || v === undefined ? '' : v instanceof Date ? v.toISOString() : String(v);
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Admin-only CSV (spec 9.7, AC-63). Full phone only here; health answers never exported (A17). */
export async function GET(req: Request) {
  const me = await getMe();
  if (!me || me.role !== 'admin') return NextResponse.json({ error: 'Faqat admin' }, { status: 403 });
  if (needsSecondStep(me)) return NextResponse.json({ error: '2 bosqichli kirish kerak' }, { status: 403 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const { where, params } = filterSql(parseFilter(sp));
  const rows = await db(me, async (tx) => {
    const r = await tx.q<Record<string, unknown>>(
      `select v.created_at, v.full_name, public.get_full_phone(v.id) as phone, v.stage, v.lost_kind, v.refuse_reason_name, v.room_name,
              v.assignee_name, v.source_name, v.region_name, v.district_name, v.street_address, v.items_label, v.ord_number,
              v.order_total, v.order_review, v.attempts_count
       from public.v_leads v ${where} order by v.created_at desc limit 50000`,
      params,
    );
    await tx.q('select public.log_export($1, $2)', ['leads_csv', r.length]);
    return r;
  });
  const header = ['created_at', 'full_name', 'phone', 'stage', 'lost_kind', 'refuse_reason', 'room', 'operator', 'source', 'region', 'district', 'street', 'items', 'ord', 'order_total', 'order_review', 'attempts'];
  const body = [header.join(','), ...rows.map((r) => Object.values(r).map(csv).join(','))].join('\n');
  return new NextResponse('﻿' + body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="ajr-lidlar-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
