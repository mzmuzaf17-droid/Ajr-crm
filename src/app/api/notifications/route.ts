import { NextResponse } from 'next/server';
import { getMe, db } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function GET() {
  const me = await getMe();
  if (!me) return NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 });
  const [items, count] = await db(me, async (tx) => [
    await tx.q(
      `select n.id, n.kind, n.lead_id, n.payload, n.created_at, n.read_at, a.full_name as actor_name,
              coalesce(l.full_name, c.full_name) as lead_name
       from public.notifications n
       left join public.profiles a on a.id = n.actor_id
       left join public.leads l on l.id = n.lead_id
       left join public.customers c on c.id = l.customer_id
       where n.user_id = auth.uid()
       order by n.created_at desc limit 30`,
    ),
    await tx.q<{ n: number }>('select count(*)::int as n from public.notifications where user_id = auth.uid() and read_at is null'),
  ]);
  return NextResponse.json({ unread: count[0]?.n ?? 0, items }, { headers: { 'Cache-Control': 'no-store' } });
}
