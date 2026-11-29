import { describe, expect, it } from 'vitest';
import { freshDb, asOwner } from './helpers';

describe('migrations and demo seed', () => {
  it('apply cleanly and produce demo data', async () => {
    const db = await freshDb();
    const rows = await asOwner(db, (tx) =>
      tx.q<{ stage: string; n: number }>('select stage::text, count(*)::int as n from public.leads group by 1 order by 1'),
    );
    console.log(rows);
    expect(rows.length).toBeGreaterThan(2);
  });
});
