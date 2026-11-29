import 'server-only';
import { revalidatePath } from 'next/cache';
import { toAppError } from '@/lib/db';

export type ActionResult<T = unknown> = { ok: true; data?: T } | { ok: false; error: string; code?: string };

/** Wraps a server action: maps DB errors ('CODE: matn') to an Uzbek message for the screen. */
export async function run<T>(fn: () => Promise<T>, revalidate: string[] = []): Promise<ActionResult<T>> {
  try {
    const data = await fn();
    for (const p of revalidate) revalidatePath(p, 'page');
    return { ok: true, data };
  } catch (e) {
    if (e && typeof e === 'object' && 'digest' in e && String((e as { digest: unknown }).digest).startsWith('NEXT_')) throw e;
    const err = toAppError(e);
    return { ok: false, error: err.message, code: err.code };
  }
}
