import { NextResponse } from 'next/server';
import { asService, isDemo } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await asService((tx) => tx.q('select l.pipeline, l.stage_version, o.delivery_state, o.delivery_version from public.users, public.v_leads l, public.orders o limit 0'));
    return NextResponse.json({ ok: true, demo: isDemo, release: 'ajr-delivery-preview-v1' });
  } catch {
    return NextResponse.json({ ok: false }, { status: 503 });
  }
}
