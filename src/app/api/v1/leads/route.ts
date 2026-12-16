import { NextResponse } from 'next/server';
import { z } from 'zod';
import { withApiUser } from '@/features/api/auth';
import { where } from '@/features/leads/queries';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/v1/leads?q=<name or phone, 3+ chars>: up to 20 leads the key's user can see (no bulk listing). */
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get('q') ?? '').trim();
  if (q.length < 3 || q.length > 100) return NextResponse.json({ error: 'q: 3–100 belgi' }, { status: 400 });
  return withApiUser(req, async (tx) => {
    const params: unknown[] = [];
    const rows = await tx.q(
      `select id, full_name, phone_e164 as phone, stage, pipeline, product_name, created_at
       from public.v_leads ${where({ q }, params)} order by created_at desc limit 20`,
      params,
    );
    return NextResponse.json({ data: rows });
  });
}

const newLead = z.object({
  full_name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(9).max(30),
  product_id: z.uuid().optional(),
  region: z.string().trim().max(100).optional(),
  address: z.string().trim().max(300).optional(),
  note: z.string().trim().max(2000).optional(),
});

/** POST /api/v1/leads {full_name, phone, ...}: a lead through the usual intake (duplicates merge as in the app). */
export async function POST(req: Request) {
  const body = newLead.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: 'bad request', issues: body.error.issues }, { status: 400 });
  return withApiUser(req, async (tx) => {
    const [r] = await tx.q<{ r: { id: string; duplicate: boolean } }>('select public.create_lead($1) as r', [
      body.data,
    ]);
    return NextResponse.json({ data: r!.r }, { status: r!.r.duplicate ? 200 : 201 });
  });
}
