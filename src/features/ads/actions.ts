'use server';
import { z } from 'zod';
import { run } from '@/lib/action';
import { db, requireMe } from '@/lib/auth';
import { parseSpend } from './spend-xlsx';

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

export interface SpendImport {
  /** Days that are new, days with another sum before, days with the same sum. */
  added: number;
  changed: number;
  same: number;
  /** so'm in the file */
  total: number;
  errors: { row: number; error: string }[];
}

/** B4.6: "check" only counts; "load" writes every row, or none if a row is wrong. */
export async function importAdSpend(form: FormData) {
  const me = await requireMe(['admin']);
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false as const, error: 'Excel faylni tanlang' };
  if (file.size > 5 * 1024 * 1024) return { ok: false as const, error: 'Fayl 5 MB dan katta bo‘lmasin' };
  const { rows, errors, fatal } = await parseSpend(Buffer.from(await file.arrayBuffer()));
  if (fatal) return { ok: false as const, error: fatal };
  // A row that cannot be read stops the load, but the other rows are still checked.
  const dry = form.get('mode') !== 'load' || errors.length > 0;
  return run<SpendImport>(async () => {
    const none: SpendImport = { added: 0, changed: 0, same: 0, total: 0, errors: [] };
    const r = rows.length
      ? await db(me, async (tx) => {
          const [x] = await tx.q<{ r: SpendImport }>('select public.import_ad_spend($1, $2, $3) as r', [
            rows,
            form.get('replace') === '1',
            dry,
          ]);
          return x!.r;
        })
      : none;
    return { ...r, errors: [...errors, ...r.errors].sort((a, b) => a.row - b.row) };
  }, PAGES);
}
