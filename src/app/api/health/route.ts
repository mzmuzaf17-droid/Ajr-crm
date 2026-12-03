import { NextResponse } from 'next/server';
import { asService, isDemo } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await asService((tx) => tx.q('select l.pipeline, l.stage_version from public.users, public.v_leads l, public.orders limit 0'));
    return NextResponse.json({ ok: true, demo: isDemo, release: 'ajr-2026-12-03' });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
