'use server';
import { revalidatePath } from 'next/cache';
import { db, requireMe } from '@/lib/auth';
import { toAppError } from '@/lib/db';
import { parseImport } from './xlsx';

export interface ImportReport {
  ok: boolean;
  dry: boolean;
  error?: string;
  total?: number;
  created?: number;
  duplicates?: number;
  errors?: { row: number; error: string }[];
}

class DryRun extends Error {
  constructor(readonly result: { created: number; duplicates: number; errors: { row: number; error: string }[] }) {
    super('dry run');
  }
}

/** "Tekshirish" runs the import and rolls it back; "Import qilish" keeps it. */
export async function importExcel(_: ImportReport | null, form: FormData): Promise<ImportReport> {
  const me = await requireMe(['rop', 'admin']);
  const dry = form.get('mode') !== 'import';
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return { ok: false, dry, error: 'Excel yoki CSV faylni tanlang' };
  if (file.size > 5 * 1024 * 1024) return { ok: false, dry, error: 'Fayl 5 MB dan katta bo‘lmasin' };
  const csv = file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv';
  const parsed = await parseImport(Buffer.from(await file.arrayBuffer()), csv ? 'csv' : 'xlsx');
  if (parsed.fatal) return { ok: false, dry, error: parsed.fatal };
  if (parsed.rows.length > 2000) return { ok: false, dry, error: 'Bir martada 2000 tagacha qator. Faylni bo‘ling' };
  const total = parsed.rows.length + parsed.errors.length;
  if (parsed.rows.length === 0) return { ok: true, dry, total, created: 0, duplicates: 0, errors: parsed.errors };
  try {
    const r = await db(me, async (tx) => {
      const [x] = await tx.q<{ r: { created: number; duplicates: number; errors: { row: number; error: string }[] } }>(
        'select public.import_leads($1) as r',
        [parsed.rows],
      );
      if (dry) throw new DryRun(x!.r);
      return x!.r;
    });
    revalidatePath('/lidlar', 'page');
    return { ok: true, dry, total, ...r, errors: [...parsed.errors, ...r.errors].sort((a, b) => a.row - b.row) };
  } catch (e) {
    if (e instanceof DryRun)
      return {
        ok: true,
        dry,
        total,
        ...e.result,
        errors: [...parsed.errors, ...e.result.errors].sort((a, b) => a.row - b.row),
      };
    return { ok: false, dry, error: toAppError(e).message };
  }
}
