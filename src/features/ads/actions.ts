'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';

const PAGES = ['/reklama'];
const day = z.iso.date('Sanani tanlang');

const spendSchema = z.object({
  source: z.uuid('Manbani tanlang'),
  from: day,
  to: day,
  /** so'm, for the whole period */
  total: z.number('Summani yozing').int().min(0),
  replace: z.boolean(),
});

/** B4.1: ad spend of a day or a period. Written days are replaced only with `replace` (error code SPEND_EXISTS). */
export async function saveAdSpend(input: z.input<typeof spendSchema>) {
  const me = await requireMe(['admin']);
  const parsed = spendSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]!.message, code: 'BAD_INPUT' };
  const v = parsed.data;
  return run(
    () =>
      db(me, (tx) =>
        tx.q('select public.save_ad_spend($1, $2, $3, $4, $5)', [v.source, v.from, v.to, v.total, v.replace]),
      ),
    PAGES,
  );
}

export async function deleteAdSpend(source: string, spendDay: string) {
  const me = await requireMe(['admin']);
  const args = [z.uuid().parse(source), day.parse(spendDay)];
  return run(() => db(me, (tx) => tx.q('select public.delete_ad_spend($1, $2)', args)), PAGES);
}
