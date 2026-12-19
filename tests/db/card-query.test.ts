import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leadCard, listLeads, neighbours } from '@/features/leads/queries';
import type { Driver } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

describe('customer card data and filtered navigation', () => {
  it('loads open tasks, recent activity and date fields for an operator-visible lead in one query', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const [created] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
        { full_name: 'Karta vazifalari sinov', phone: '97 004 51 77' },
      ]);
      const lead = created!.r.id;
      // A new lead has its call task; three more open tasks: the card shows the soonest three and counts all.
      for (const h of [3, 1, 2])
        await tx.q('select public.create_task($1)', [
          { lead_id: lead, title: `Vazifa ${h}`, due_at: new Date(Date.now() + h * 3600_000).toISOString() },
        ]);
      const card = await leadCard(tx, lead);
      expect(card?.lead.id).toBe(lead);
      expect(card?.events.length).toBeGreaterThan(0);
      expect(card?.events[0]!.created_at).toBeInstanceOf(Date);
      expect(card?.tasks).toHaveLength(3);
      expect(card?.tasks[0]!.due_at).toBeInstanceOf(Date);
      const due = card!.tasks.map((t) => t.due_at.getTime());
      expect(due).toEqual([...due].sort((a, b) => a - b));
      expect(card?.tasksTotal).toBe(4);
      expect(card?.items).toEqual([]);
      expect(card?.order).toBeNull();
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
