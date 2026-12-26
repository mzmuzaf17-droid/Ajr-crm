'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';

const PAGES = ['/', '/arizalar', '/lidlar', '/vazifalar', '/xona'];

export type FailReason = 'no_phone' | 'empty_phone' | 'bad_phone' | 'error';
/** 18.3: an application that gave no lead (public.failed_applications). */
export interface FailedApplication {
  id: string;
  reason: FailReason;
  source: string;
  full_name: string | null;
  phone: string | null;
  product: string | null;
  region: string | null;
  address: string | null;
  note: string | null;
  fields: string[];
  phones: { field: string; value: string }[];
  times: number;
  created_at: Date;
  last_at: Date;
}

/** `id` is null when the client's card is not the caller's to open, or the application was already counted. */
export async function fixApplication(id: string, phone: string, name: string) {
  const me = await requireMe(['rop', 'admin']);
  const a = z.uuid().parse(id);
  const v = z.object({ phone: z.string().max(60), name: z.string().trim().max(100) }).parse({ phone, name });
  return run(async () => {
    const [row] = await db(me, (tx) =>
      tx.q<{ r: { id: string | null; duplicate: boolean } }>('select public.fix_application($1, $2, $3) as r', [
        a,
        v.phone,
        v.name,
      ]),
    );
    return row!.r;
  }, PAGES);
}

export async function dismissApplication(id: string) {
  const me = await requireMe(['rop', 'admin']);
  const a = z.uuid().parse(id);
  return run(async () => {
    await db(me, (tx) => tx.q('select public.dismiss_application($1)', [a]));
  }, PAGES);
}
