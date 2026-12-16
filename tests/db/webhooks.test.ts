// Backend plan step 9: outgoing webhooks (through the outbox) and "stage → task" rules.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

const as = (tx: Tx, uid: string) =>
  tx.q(`select set_config('request.jwt.claims', $1, true), set_config('role', 'authenticated', true)`, [
    JSON.stringify({ sub: uid }),
  ]);
const hook = (tx: Tx, p: object, secret: string | null = 's3cret-s3cret-s3cret') =>
  tx.q<{ id: string }>('select public.admin_save_webhook($1, $2) as id', [p, secret]);
const jobs = (tx: Tx) =>
  tx.q<{ payload: { webhook_id: string; event: string; data: Record<string, unknown> } }>(
    `select payload from app_private.outbox where kind = 'webhook.send' order by id`,
  );
const newLead = async (tx: Tx) =>
  (
    await tx.q<{ r: { id: string } }>(`select public.create_lead($1) as r`, [
      { full_name: 'Hook Test', phone: '+998935550101' },
    ])
  )[0]!.r.id;

describe('webhooks', () => {
  it('only the admin adds one; https only; the secret is never readable', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.rop);
      await expect(hook(tx, { name: 'X', url: 'https://x.uz/h', events: ['lead.created'] })).rejects.toThrow();
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await expect(hook(tx, { name: 'X', url: 'http://x.uz/h', events: ['lead.created'] })).rejects.toThrow(/https/);
    });
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await hook(tx, { name: 'X', url: 'https://x.uz/h', events: ['lead.created'] });
      const [w] = await tx.q<Record<string, unknown>>('select * from public.admin_webhooks()');
      expect(w).toMatchObject({ name: 'X', url: 'https://x.uz/h', events: ['lead.created'], is_active: true });
      expect(w).not.toHaveProperty('secret');
      await expect(tx.q('select * from app_private.webhooks')).rejects.toThrow();
    });
  });

  it('a new lead and a stage change queue one job per subscribed webhook; no name or phone in it', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const [a] = await hook(tx, { name: 'A', url: 'https://a.uz/h', events: ['lead.created', 'lead.stage_changed'] });
      await hook(tx, { name: 'B', url: 'https://b.uz/h', events: ['lead.stage_changed'] });
      const [off] = await hook(tx, { name: 'C', url: 'https://c.uz/h', events: ['lead.created'] });
      await hook(
        tx,
        { id: off!.id, name: 'C', url: 'https://c.uz/h', events: ['lead.created'], is_active: false },
        null,
      );
      await as(tx, U.operator);
      const lead = await newLead(tx);
      await tx.q('reset role');
      const created = await jobs(tx);
      expect(created).toHaveLength(1);
      expect(created[0]!.payload).toMatchObject({ webhook_id: a!.id, event: 'lead.created', data: { lead_id: lead } });
      expect(JSON.stringify(created)).not.toMatch(/Hook Test|998935550101/);
      await as(tx, U.operator);
      await tx.q(`select public.change_stage($1, 'no_answer', '{}')`, [lead]);
      await tx.q('reset role');
      const all = await jobs(tx);
      expect(all.filter((j) => j.payload.event === 'lead.stage_changed')).toHaveLength(2);
      expect(all.at(-1)!.payload.data).toMatchObject({ lead_id: lead, from: 'new', to: 'no_answer' });
    });
  });
});

describe('stage → task rules', () => {
  it('reaching the stage adds a task for the owner, due after the set hours', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      await tx.q('select public.admin_save_rule($1)', [
        { to_stage: 'no_answer', task_kind: 'call', due_hours: 2, title: 'Yana bir urinish' },
      ]);
      await as(tx, U.operator);
      const lead = await newLead(tx);
      await tx.q(`select public.change_stage($1, 'no_answer', '{}')`, [lead]);
      const t = await tx.q<{ assignee_id: string; hours: number }>(
        `select assignee_id, round(extract(epoch from due_at - now()) / 3600)::int as hours
         from public.tasks where lead_id = $1 and title = 'Yana bir urinish'`,
        [lead],
      );
      expect(t).toEqual([{ assignee_id: U.operator, hours: 2 }]);
    });
  });

  it('a rule turned off adds nothing', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.admin);
      const [r] = await tx.q<{ id: string }>('select public.admin_save_rule($1) as id', [
        { to_stage: 'no_answer', task_kind: 'call', due_hours: 1, title: 'O‘chiq qoida' },
      ]);
      await tx.q('select public.admin_save_rule($1)', [{ id: r!.id, is_active: false }]);
      await as(tx, U.operator);
      const lead = await newLead(tx);
      await tx.q(`select public.change_stage($1, 'no_answer', '{}')`, [lead]);
      expect(await tx.q(`select 1 from public.tasks where title = 'O‘chiq qoida'`)).toEqual([]);
    });
  });
});
