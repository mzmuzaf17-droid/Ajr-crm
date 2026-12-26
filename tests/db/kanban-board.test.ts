import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cardStatus } from '@/features/leads/kanban-status';
import { kanbanLeads, listLeads, type LeadFilter } from '@/features/leads/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { laneOf } from '@/features/leads/stage-rules';
import { LANES } from '@/lib/labels';
import { asUser, freshDb } from './helpers';

let database: Driver;
beforeAll(async () => {
  database = await freshDb();
});
afterAll(async () => {
  await database?.close();
});

/** Every column: the badge count is the number of leads in that lane under the same filter, cards never exceed it. */
async function expectColumnsMatch(tx: Tx, f: LeadFilter, perColumn: number) {
  const board = await kanbanLeads(tx, f, perColumn);
  let total = 0;
  for (const stage of LANES) {
    const col = board[stage];
    const filtered = await listLeads(tx, { ...f, stage }, 1, 1000);
    expect(col.count, stage).toBe(filtered.total);
    expect(col.count, stage).toBe(filtered.rows.length);
    expect(col.rows.length, stage).toBe(Math.min(col.count, perColumn));
    expect(new Set(col.rows.map((r) => r.id)).size, stage).toBe(col.rows.length);
    expect(col.rows.every((r) => laneOf(r) === stage), stage).toBe(true);
    const ids = new Set(filtered.rows.map((r) => r.id));
    expect(col.rows.every((r) => ids.has(r.id)), stage).toBe(true);
    total += col.count;
  }
  expect(total).toBe((await listLeads(tx, f, 1, 1)).total);
  return board;
}

describe('kanban column counts', () => {
  it('match the filtered leads for an operator (only their own) and for the ROP', async () => {
    for (const uid of [users.operator, users.rop]) {
      await asUser(database, uid, async (tx) => {
        const board = await expectColumnsMatch(tx, { pipeline: 'lidlar' }, 60);
        // The demo has enough leads to fill a column past a small limit: "yana N ta" is then needed.
        const small = await expectColumnsMatch(tx, { pipeline: 'lidlar' }, 3);
        expect(LANES.some((s) => small[s].count > small[s].rows.length)).toBe(true);
        const [product] = await tx.q<{ id: string }>('select id from public.products order by sort limit 1');
        await expectColumnsMatch(tx, { pipeline: 'lidlar', product: product!.id }, 5);
        await expectColumnsMatch(tx, { pipeline: 'lidlar', q: 'a' }, 5);
        if (uid === users.operator) {
          const [{ n }] = (await tx.q<{ n: number }>(
            `select count(*)::int as n from public.v_leads where pipeline = 'lidlar' and owner_id is distinct from $1`,
            [users.operator],
          )) as [{ n: number }];
          // An operator's board holds only the leads they may see (their own).
          expect(n).toBe(0);
          expect(LANES.reduce((s, st) => s + board[st].count, 0)).toBeGreaterThan(0);
        }
      });
    }
  });
});

describe('kanban due chip', () => {
  it('a new lead is due at once (the "call now" task): the card shows that time, but not as late (U33)', async () => {
    await asUser(database, users.operator, async (tx) => {
      const [lead] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
        { full_name: 'Kanban sana sinov', phone: '97 003 44 31' },
      ]);
      const [row] = await tx.q<{ next_due: Date; created_at: Date; db_now: Date }>(
        'select next_due, created_at, now() as db_now from public.v_leads where id = $1',
        [lead!.r.id],
      );
      expect(row!.next_due.getTime()).toBe(row!.db_now.getTime());
      const card = {
        stage: 'new' as const,
        next_due: row!.next_due.toISOString(),
        order_total: null,
        lost_reason: null,
        stage_changed_at: row!.created_at.toISOString(),
      };
      const after = new Date(row!.db_now.getTime() + 60_000);
      expect(cardStatus(card, after)).toMatchObject({ kind: 'due', tone: 'overdue', late: false });
      expect(cardStatus({ ...card, stage: 'callback' }, after)).toMatchObject({ kind: 'due', late: true });
    });
  });

  it('a closed lead may keep an open personal task, but its card shows no due chip', async () => {
    await asUser(database, users.operator, async (tx) => {
      const [lead] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
        { full_name: 'Kanban yopiq sinov', phone: '97 004 44 31' },
      ]);
      const id = lead!.r.id;
      await tx.q('select public.change_stage($1, $2, $3)', [id, 'refused', { reason: 'expensive' }]);
      await tx.q('select public.create_task($1)', [
        { lead_id: id, title: 'Keyinroq yana taklif', due_at: new Date(Date.now() + 3600_000).toISOString() },
      ]);
      const [row] = await tx.q<{
        is_open: boolean;
        next_due: Date | null;
        lost_reason: 'expensive';
        stage_changed_at: Date;
      }>('select is_open, next_due, lost_reason, stage_changed_at from public.v_leads where id = $1',
        [id],
      );
      expect(row).toMatchObject({ is_open: false, lost_reason: 'expensive' });
      expect(row!.next_due).not.toBeNull();
      const later = new Date(Date.now() + 2 * 86400_000);
      expect(
        cardStatus(
          {
            stage: 'refused',
            next_due: row!.next_due!.toISOString(),
            order_total: null,
            lost_reason: 'expensive',
            stage_changed_at: row!.stage_changed_at.toISOString(),
          },
          later,
        ),
      ).toMatchObject({ kind: 'closed', late: false, line: 'Qimmat' });
    });
  });

  it('open leads: next_due is the earliest open task, so red means that task time has passed', async () => {
    await asUser(database, users.operator, async (tx) => {
      const rows = await tx.q<{ id: string; next_due: Date | null; earliest: Date | null }>(
        `select l.id, l.next_due,
           (select min(due_at) from public.tasks t where t.lead_id = l.id and t.done_at is null and t.canceled_at is null) as earliest
         from public.v_leads l where l.is_open and l.pipeline = 'lidlar'`,
      );
      expect(rows.length).toBeGreaterThan(0);
      for (const r of rows) expect(r.next_due?.getTime() ?? null).toBe(r.earliest?.getTime() ?? null);
    });
  });
});
