// B4.3 (docs/loyiha.md 17): after 3 returned orders the client is asked to pay first.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_USERS } from '@/lib/db/seed-demo';
import { asOwner, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db.close();
});

/** A client of `operator`; the earlier orders were sold by operator2 (null = not sent yet; 'canceled*' = never sent). */
async function client(tx: Tx, states: (string | null)[]) {
  const [c] = await tx.q<{ id: string }>(
    `insert into public.customers (full_name, phone_e164) values ('Test Mijoz', '+998990009901') returning id`,
  );
  const lead = async (owner: string, stage: string) =>
    (
      await tx.q<{ id: string }>(
        `insert into public.leads (customer_id, source_id, room_id, owner_id, stage)
         select $1, source_id, room_id, $2, $3::public.lead_stage from public.leads where room_id is not null limit 1 returning id`,
        [c!.id, owner, stage],
      )
    )[0]!.id;
  const mine = await lead(DEMO_USERS.operator, 'consulting');
  for (const s of states)
    await tx.q(
      `insert into public.orders (lead_id, total, delivery_state, handed_at, approval) values ($1, 400000, $2, case when $3::boolean then now() end, 'ok')`,
      [await lead(DEMO_USERS.operator2, 'confirmed'), s?.replace('*', '') ?? null, s !== null && !s.endsWith('*')],
    );
  return mine;
}
const advice = async (tx: Tx, uid: string, lead: string) => {
  await tx.q(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: uid })]);
  await tx.exec('set local role authenticated');
  return (await tx.q<{ n: number | null }>('select public.prepay_advice($1) as n', [lead]))[0]!.n;
};

describe('prepay_advice', () => {
  it.each<[(string | null)[], number | null]>([
    [[], null],
    [['returned', 'returned'], null],
    [['returned', 'returned', 'returned'], 3],
    [['returned', 'canceled', 'returned', 'returned'], 4],
    // Delivered, still on the way, not sent, and canceled before it was sent are not returns.
    [['returned', 'returned', 'delivered', 'with_courier', null, 'canceled*'], null],
  ])('%j → %s', (states, want) =>
    asOwner(db, async (tx) => {
      const lead = await client(tx, states);
      expect(await advice(tx, DEMO_USERS.operator, lead)).toBe(want);
    }),
  );

  it('says nothing about a lead the worker cannot see', () =>
    asOwner(db, async (tx) => {
      const lead = await client(tx, ['returned', 'returned', 'returned']);
      expect(await advice(tx, DEMO_USERS.operator2, lead)).toBeNull();
    }));
});
