import { NextResponse } from 'next/server';
import { asService, isDemo } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await asService((tx) => tx.q('select 1 from public.users, public.leads, public.orders limit 0'));
    return NextResponse.json({ ok: true, demo: isDemo });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
