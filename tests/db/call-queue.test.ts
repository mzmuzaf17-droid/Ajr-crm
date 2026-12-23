import { afterAll, beforeAll, expect, it } from 'vitest';
import { baseFilter, customerHistory, listCustomers } from '@/features/customers/queries';
import { callQueue, taskBoard } from '@/features/tasks/queries';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS as users } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

/** docs/loyiha.md, "UX tuzatish 5 (2026-12-23)": U27 calls in one place. */

let database: Driver;
beforeAll(async () => {
  database = await freshDb({ demo: true });
});
afterAll(async () => {
  await database?.close();
});

const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

/** Leaves the operator with exactly these leads, each with one call task at the given hour from now. */
async function onlyLeads(tx: Tx, hours: number[]) {
  const rows = await tx.q<{ lead_id: string }>(
    `select lead_id from public.v_tasks where kind in ('call', 'retry', 'callback') and lead_id is not null`,
  );
  for (const r of rows) await tx.q('select public.change_stage($1, $2, $3)', [r.lead_id, 'invalid', {}]);
  const ids: string[] = [];
  for (const [i, h] of hours.entries()) {
    const [r] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
      { full_name: `Navbat ${i + 1}`, phone: `97 010 20 ${30 + i}` },
    ]);
    ids.push(r!.r.id);
    await tx.q('select public.change_stage($1, $2, $3)', [r!.r.id, 'callback', { due_at: inHours(h) }]);
  }
  return ids;
}
const dueOf = async (tx: Tx, lead: string) =>
  (
    await tx.q<{ due_at: Date }>('select due_at from public.v_tasks where lead_id = $1', [lead])
  )[0]!.due_at.toISOString();

it('goes through the calls by time, and saving a result does not lose the place', async () => {
  await asUser(database, users.operator, async (tx) => {
    const [third, first, second] = (await onlyLeads(tx, [0.03, 0.01, 0.02])) as [string, string, string];
    const cursor = await dueOf(tx, first);
    const q = await callQueue(tx, first, cursor);
    expect(q).toMatchObject({ prev: null, done: false });
    expect(q.next).toMatchObject({ lead_id: second, full_name: 'Navbat 3' });

    const middle = await callQueue(tx, second, await dueOf(tx, second));
    expect(middle.prev?.lead_id).toBe(first);
    expect(middle.next?.lead_id).toBe(third);

    // The result moves this lead's call to a later day. The next call is still the second one.
    await tx.q('select public.change_stage($1, $2, $3)', [first, 'callback', { due_at: inHours(72) }]);
    const after = await callQueue(tx, first, cursor);
    expect(after.done).toBe(true);
    expect(after.next?.lead_id).toBe(second);

    // Without a cursor the place is the lead's own task: now the last one.
    expect((await callQueue(tx, first, null)).next).toBeNull();
  });
});

it('counts the calls left for now and today, without the open lead', async () => {
  await asUser(database, users.operator, async (tx) => {
    const [a, , later] = (await onlyLeads(tx, [0.01, 0.02, 72])) as [string, string, string];
    const due = await dueOf(tx, a);
    const [today] = await tx.q<{ n: number }>(
      `select count(*)::int as n from public.v_tasks
       where bucket in ('overdue', 'today') and kind in ('call', 'retry', 'callback') and lead_id is not null and lead_id <> $1`,
      [a],
    );
    expect((await callQueue(tx, a, due)).left).toBe(today!.n);
    expect((await callQueue(tx, later, null)).left).toBe(today!.n + (await isToday(tx, a)));
  });
});
const isToday = async (tx: Tx, lead: string) =>
  (
    await tx.q<{ n: number }>(
      `select count(*)::int as n from public.v_tasks where lead_id = $1 and bucket in ('overdue', 'today')`,
      [lead],
    )
  )[0]!.n;

it('an operator walks only through their own calls', async () => {
  const mine = await asUser(database, users.operator, async (tx) => (await taskBoard(tx, true)).rows);
  const other = await asUser(database, users.operator2, async (tx) => (await taskBoard(tx, true)).rows);
  expect(mine.length).toBeGreaterThan(0);
  expect(other.length).toBeGreaterThan(0);
  const ids = new Set(mine.map((r) => r.lead_id));
  expect(other.some((r) => ids.has(r.lead_id))).toBe(false);
  await asUser(database, users.operator, async (tx) => {
    const q = await callQueue(tx, other[0]!.lead_id!, null);
    expect(q.prev).toBeNull();
    if (q.next) expect(ids.has(q.next.lead_id)).toBe(true);
  });
});

it('a task card has what the call needs: full phone and the data for saving the result', async () => {
  await asUser(database, users.operator, async (tx) => {
    const { rows, counts } = await taskBoard(tx, false);
    const calls = rows.filter((r) => r.lead_id && r.kind !== 'other');
    expect(calls.length).toBeGreaterThan(0);
    for (const r of calls) {
      expect(r.phone).toMatch(/^\+998\d{9}$/);
      expect(r.stage_version).toEqual(expect.any(Number));
    }
    const personal = rows.find((r) => !r.lead_id);
    expect(personal).toMatchObject({ phone: null, stage_version: null });
    expect(counts.overdue + counts.today + counts.later).toBe(rows.length);
  });
});

it('buyers are listed with the full phone number', async () => {
  await asUser(database, users.operator, async (tx) => {
    const { rows } = await listCustomers(tx, { ...baseFilter({}), onlyBuyers: true });
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r.phone_e164).toMatch(/^\+998\d{9}$/);
    const [last] = await customerHistory(tx, rows[0]!.customer_id);
    expect(last!.phone_e164).toBe(rows[0]!.phone_e164);
  });
});
