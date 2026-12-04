import { beforeAll, expect, it } from 'vitest';
import { readCallTimes, readReport } from '@/features/analytics/queries';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import type { Driver } from '@/lib/db/driver';
import { localDateISO } from '@/lib/format';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});

it('separates pipelines, splits card and order dates, and keeps operator visibility', async () => {
  await asOwner(db, async (tx) => {
    const [own] = await tx.q<{ id: string; source_id: string; product_id: string }>(
      "select id, source_id, product_id from public.leads where owner_id=$1 and stage='confirmed' order by created_at desc limit 1",
      [U.operator],
    );
    const [other] = await tx.q<{ id: string }>(
      "select id from public.leads where owner_id=$1 and stage='confirmed' order by created_at desc limit 1",
      [U.operator2],
    );
    expect(own && other).toBeTruthy();
    await tx.q(`update public.leads set pipeline='baza', created_at='2026-12-01T18:55:00Z' where id in ($1,$2)`, [
      own!.id,
      other!.id,
    ]);
    await tx.q(`update public.orders set confirmed_at='2026-12-01T19:05:00Z' where lead_id in ($1,$2)`, [
      own!.id,
      other!.id,
    ]);
    await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: U.operator })]);
    await tx.q('set local role authenticated');

    const [all, lidlar, baza] = await Promise.all([
      readReport(tx, '2026-12-01', '2026-12-02', null, null, null),
      readReport(tx, '2026-12-01', '2026-12-02', null, null, 'lidlar'),
      readReport(tx, '2026-12-01', '2026-12-02', null, null, 'baza'),
    ]);
    expect(baza.funnel.leads).toBe(1);
    expect(baza.orders_in_period.count).toBe(1);
    expect(baza.daily.map(({ leads, orders }) => [leads, orders])).toEqual([
      [1, 0],
      [0, 1],
    ]);
    expect(all.funnel.leads).toBe(lidlar.funnel.leads + baza.funnel.leads);
    expect(all.orders_in_period.sum).toBe(lidlar.orders_in_period.sum + baza.orders_in_period.sum);

    const day = await readReport(tx, '2026-12-02', '2026-12-02', own!.source_id, own!.product_id, 'baza');
    expect(day.funnel.leads).toBe(0);
    expect(day.orders_in_period.count).toBe(1);
    expect(
      (await readReport(tx, '2026-12-02', '2026-12-02', '00000000-0000-4000-8000-000000000000', null, 'baza'))
        .orders_in_period.count,
    ).toBe(0);

    const [every, incoming, repeat] = await Promise.all([
      readCallTimes(tx, null, null, null),
      readCallTimes(tx, null, null, 'lidlar'),
      readCallTimes(tx, own!.source_id, own!.product_id, 'baza'),
    ]);
    const count = (cells: typeof every) => cells.reduce((sum, cell) => sum + cell.calls, 0);
    expect(count(repeat)).toBeGreaterThan(0);
    expect(count(every)).toBe(count(incoming) + count(repeat));
    const today = localDateISO();
    const [legacy] = await tx.q<{ n: { funnel: { leads: number } } }>('select public.analytics($1,$2) as n', [
      today,
      today,
    ]);
    expect((await readReport(tx, today, today, null, null, null)).funnel.leads).toBe(legacy!.n.funnel.leads);
  });
});
