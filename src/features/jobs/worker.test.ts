import { describe, expect, it, vi } from 'vitest';

const calls: [string, unknown[] | undefined][] = [];
vi.mock('@/lib/db', () => ({
  asService: (fn: (tx: unknown) => unknown) =>
    fn({
      q: async (sql: string, params?: unknown[]) => {
        calls.push([sql, params]);
        return sql.includes('outbox_take')
          ? [
              { id: '1', kind: 'ok', payload: { n: 1 } },
              { id: '2', kind: 'boom', payload: {} },
              { id: '3', kind: 'unknown', payload: {} },
            ]
          : [];
      },
    }),
}));

const { runJobs } = await import('./worker');

describe('runJobs', () => {
  it('marks a job done when its handler succeeds, failed (with the reason) otherwise', async () => {
    const ok = vi.fn().mockResolvedValue(undefined);
    const r = await runJobs({ ok, boom: () => Promise.reject(new Error('Telegram 502')) });
    expect(r).toEqual({ done: 1, failed: 2 });
    expect(ok).toHaveBeenCalledWith({ n: 1 });
    expect(calls.filter(([s]) => s.includes('outbox_done')).map(([, p]) => p)).toEqual([['1']]);
    expect(calls.filter(([s]) => s.includes('outbox_fail')).map(([, p]) => p)).toEqual([
      ['2', 'Telegram 502'],
      ['3', 'no handler for unknown'],
    ]);
  });
});
