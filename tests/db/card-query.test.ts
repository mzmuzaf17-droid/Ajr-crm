import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leadCard, listLeads, neighbours } from '@/features/leads/queries';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

describe('customer card data and filtered navigation', () => {
  it('loads task, recent activity and date fields for an operator-visible lead', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { rows } = await listLeads(tx, { stage: 'new' }, 1);
      expect(rows.length).toBeGreaterThan(0);
      const card = await leadCard(tx, rows[0]!.id);
      expect(card?.lead.id).toBe(rows[0]!.id);
      expect(card?.events.length).toBeGreaterThan(0);
      expect(card?.events[0]!.created_at).toBeInstanceOf(Date);
      expect(card?.task?.due_at).toBeInstanceOf(Date);
      expect(card?.items).toEqual([]);
      expect(card?.order).toBeNull();
    });
  });

  it('keeps new notes after 300 entries and still shows an older pinned note', async () => {
    await asOwner(db, async (tx) => {
      const [lead] = await tx.q<{ id: string }>("select id from public.leads where owner_id = $1 and stage = 'new' limit 1", [DEMO_USERS.operator]);
      await tx.q(`insert into public.lead_events (lead_id, actor_id, kind, note, created_at, pinned_at)
        values ($1, $2, 'note', 'Eski muhim izoh', now() - interval '40 days', now() - interval '40 days')`, [lead!.id, DEMO_USERS.operator]);
      await tx.q(`insert into public.lead_events (lead_id, actor_id, kind, created_at)
        values ($1, $2, 'call', now() - interval '39 days')`, [lead!.id, DEMO_USERS.operator]);
      await tx.q(`insert into public.lead_events (lead_id, actor_id, kind, note, created_at)
        select $1, $2, 'note', 'Izoh-' || i, now() - interval '360 minutes' + (i * interval '1 minute')
        from generate_series(1, 350) i`, [lead!.id, DEMO_USERS.operator]);
      await tx.q("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: DEMO_USERS.operator })]);
      await tx.q('set local role authenticated');
      const card = await leadCard(tx, lead!.id);
      expect(card?.events.some((event) => event.note === 'Izoh-350')).toBe(true);
      expect(card?.events.some((event) => event.note === 'Izoh-1')).toBe(false);
      expect(card?.events.filter((event) => event.pinned_at).map((event) => event.note)).toEqual(['Eski muhim izoh']);
      expect(card?.events.length).toBeLessThanOrEqual(301);
      expect(card?.events.some((event) => event.kind === 'call')).toBe(false);
      expect(card?.callCount).toBeGreaterThanOrEqual(1);
    });
  });

  it('keeps the list order and filter when retrieving previous and next', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const f = { stage: 'new' } as const;
      const { rows, total } = await listLeads(tx, f, 1);
      expect(rows.length).toBeGreaterThan(1);
      expect(await neighbours(tx, f, rows[0]!.id)).toEqual({
        index: 0,
        total,
        prev: null,
        next: rows[1]!.id,
      });
      expect(await neighbours(tx, f, rows[1]!.id)).toEqual({
        index: 1,
        total,
        prev: rows[0]!.id,
        next: rows[2]?.id ?? null,
      });
      expect(await leadCard(tx, 'invalid-id')).toBeNull();
    });
  });
});
