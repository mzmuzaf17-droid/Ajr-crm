import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadNews } from '@/features/notifications/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

/** U33: one "Xabarlar" list, the numbers of the side panel, "Oxirgi ochilganlar" and "Oy rejasi". */

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const operator = { id: users.operator, role: 'operator' as const };
const rop = { id: users.rop, role: 'rop' as const };
const one = async <T>(tx: Tx, sql: string, params: unknown[] = []) => (await tx.q<{ r: T }>(sql, params))[0]!.r;
const newLead = async (tx: Tx, full_name: string, phone: string) =>
  (await one<{ id: string }>(tx, 'select public.create_lead($1) as r', [{ full_name, phone }])).id;
const unreadNotes = (tx: Tx) => one<number>(tx, 'select count(*)::int as r from public.my_chat(100) where unread');

describe('news for the panel and "Xabarlar"', () => {
  it('counts are the same as the lists they lead to', async () => {
    for (const me of [operator, rop])
      await asUser(db, me.id, async (tx) => {
        const n = await loadNews(tx, me, []);
        expect(n.overdue).toBe(await one(tx, `select count(*)::int as r from public.v_tasks where bucket = 'overdue'`));
        expect(n.newLeads).toBe(
          await one(tx, `select count(*)::int as r from public.v_leads where stage = 'new' and pipeline = 'lidlar'`),
        );
        expect(n.newLeads).toBeGreaterThan(0);
        expect(n.unseen).toBe(n.newLeads);
        expect(n.leads.length).toBe(Math.min(3, n.newLeads));
        const at = n.leads.map((l) => l.at);
        expect(at).toEqual([...at].sort().reverse());
      });
  });

  it('"Hammasi o‘qildi": messages are read and new leads are seen, the leads themselves do not change', async () => {
    await asUser(db, users.operator, async (tx) => {
      const id = await newLead(tx, 'Xabar sinov', '97 033 10 01');
      const before = await loadNews(tx, operator, []);
      expect(before.leads[0]).toMatchObject({ id, full_name: 'Xabar sinov', unread: true });
      const other = await one<number>(
        tx,
        `select count(*)::int as r from public.users where messages_seen_at is not null and id <> $1`,
        [users.operator],
      );

      await tx.q('select public.mark_messages_read()');
      const after = await loadNews(tx, operator, []);
      expect(after.unseen).toBe(0);
      expect(after.leads.every((l) => !l.unread)).toBe(true);
      expect(after.newLeads).toBe(before.newLeads);
      expect(await unreadNotes(tx)).toBe(0);
      expect(await one(tx, 'select stage as r from public.leads where id = $1', [id])).toBe('new');
      // Only my own mark moves.
      expect(
        await one(tx, `select count(*)::int as r from public.users where messages_seen_at is not null and id <> $1`, [
          users.operator,
        ]),
      ).toBe(other);
    });
  });

  it('a lead given to me later is new for me, even if it came to the company long ago', async () => {
    await asUser(db, users.operator, async (tx) => {
      await tx.q('select public.mark_messages_read()');
      const id = await newLead(tx, 'Berilgan lid', '97 033 10 02');
      await tx.exec('reset role');
      await tx.q(`update public.users set messages_seen_at = now() - interval '1 second' where id = $1`, [
        users.operator,
      ]);
      await tx.q(`update public.leads set created_at = now() - interval '3 days', assigned_at = now() where id = $1`, [
        id,
      ]);
      await tx.exec('set local role authenticated');
      const n = await loadNews(tx, operator, []);
      expect(n.unseen).toBe(1);
      expect(n.leads[0]).toMatchObject({ id, unread: true });
    });
  });

  it('recently opened: in the asked order, and only leads this user may see', async () => {
    const { mine, theirs } = await asUser(db, users.rop, async (tx) => {
      const ids = (uid: string) =>
        tx.q<{ id: string }>(
          `select id from public.v_leads where owner_id = $1 and pipeline = 'lidlar' order by created_at desc limit 2`,
          [uid],
        );
      return {
        mine: (await ids(users.operator)).map((r) => r.id),
        theirs: (await ids(users.operator2)).map((r) => r.id),
      };
    });
    expect(mine).toHaveLength(2);
    expect(theirs.length).toBeGreaterThan(0);
    await asUser(db, users.operator, async (tx) => {
      const n = await loadNews(tx, operator, [mine[1]!, theirs[0]!, mine[0]!]);
      expect(n.recent.map((r) => r.id)).toEqual([mine[1], mine[0]]);
      expect(n.recent[0]).toEqual({ id: mine[1], full_name: expect.any(String), stage: expect.any(String) });
      expect((await loadNews(tx, operator, [])).recent).toEqual([]);
    });
  });

  it('month plan: the same numbers as plan_status, for operators only', async () => {
    await asUser(db, users.operator, async (tx) => {
      const ps = await one<{ progress: number | null; sold_today: number }>(tx, 'select public.plan_status() as r');
      const n = await loadNews(tx, operator, []);
      expect(n.plan).toEqual({ progress: ps.progress, today: Number(ps.sold_today) });
    });
    await asUser(db, users.rop, async (tx) => expect((await loadNews(tx, rop, [])).plan).toBeNull());
  });
});
