import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { asService } from '@/lib/db';

export const dynamic = 'force-dynamic';

/** Scheduled jobs for hosts without pg_cron (Airnet: system cron every minute). Requires CRON_SECRET. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET;
  const given = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!secret || given.length !== secret.length || !timingSafeEqual(Buffer.from(given), Buffer.from(secret))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const [r] = await asService((tx) => tx.q<{ r: unknown }>('select public.run_jobs() as r'));
  return NextResponse.json({ ok: true, result: r?.r });
}
