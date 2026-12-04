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

  it('lists a linked manual task beside the call task and removes only the completed task', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const { rows } = await listLeads(tx, { stage: 'new' }, 1);
      const lead = rows[0]!.id;
      const initial = await leadCard(tx, lead);
      expect(initial?.tasks[0]?.kind).toBe('call');
      const [manual] = await tx.q<{ id: string }>('select public.create_task($1) as id', [
        { lead_id: lead, title: 'Kartadagi vazifa', due_at: new Date(Date.now() + 3600_000).toISOString() },
      ]);
      const withManual = await leadCard(tx, lead);
      expect(withManual?.tasks.map((row) => row.id)).toEqual([initial?.tasks[0]?.id, manual?.id]);
      await tx.q('select public.complete_task($1)', [manual!.id]);
      const after = await leadCard(tx, lead);
      expect(after?.tasks.map((row) => row.id)).toEqual([initial?.tasks[0]?.id]);
      expect(after?.events.some((row) => row.kind === 'task_done' && row.note === 'Kartadagi vazifa')).toBe(true);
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
