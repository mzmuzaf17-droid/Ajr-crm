import { NextResponse } from 'next/server';
import { withApiUser } from '@/features/api/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET /api/v1/orders?lead=<id>: status of that lead's order (public.order_list checks who may see it). */
export async function GET(req: Request) {
  const lead = new URL(req.url).searchParams.get('lead') ?? '';
  if (!UUID.test(lead)) return NextResponse.json({ error: 'lead: uuid' }, { status: 400 });
  return withApiUser(req, async (tx) => {
    const rows = await tx.q(
      `select id, lead_id, status, total, course_days, created_at, approved_at, handed_at, closed_at, refuse_reason
       from public.order_list($1)`,
      [lead],
    );
    return NextResponse.json({ data: rows });
  });
}
