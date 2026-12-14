// MVP step 10 (docs/loyiha.md 17): pay = 10 % of "Muvaffaqiyatli" orders; report per operator.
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
const owner = (tx: Tx) => tx.q(`select set_config('role', 'postgres', true)`);
type Row = {
  operator_name: string;
  user_id: string;
  orders: number;
  success: number;
  success_sum: string;
  refused: number;
  pay: string;
};
const report = (tx: Tx) => tx.q<Row>('select * from public.salary_report()');

/** This month's demo orders of the operator: one success of 1 000 000, one refused, one just approved. */
async function setupMonth(tx: Tx) {
  await owner(tx);
  // Only the three orders below count this month.
  await tx.q(
    `update public.orders set confirmed_at = now() - interval '400 days', closed_at = now() - interval '400 days'`,
  );
  const ids = (
    await tx.q<{ id: string }>('select id from public.orders where created_by = $1 order by id limit 3', [U.operator])
  ).map((r) => r.id);
  await tx.q(
    `update public.orders set confirmed_at = now(), status = 'success', total = 1000000, closed_at = now() where id = $1`,
    [ids[0]],
  );
  await tx.q(
    `update public.orders set confirmed_at = now(), status = 'refused', total = 500000, closed_at = now() where id = $1`,
    [ids[1]],
  );
  await tx.q(
    `update public.orders set confirmed_at = now(), status = 'approved', total = 300000, closed_at = null where id = $1`,
    [ids[2]],
  );
}

describe('pay and report', () => {
  it('pay is 10 % of the successful orders only', async () => {
    await asOwner(db, async (tx) => {
      await setupMonth(tx);
      await as(tx, U.operator);
      const [d] = await tx.q<{ pay: string; count: string }>(
        `select public.dashboard() -> 'pay' ->> 'total' as pay, public.dashboard() ->> 'confirmed_count' as count`,
      );
      expect(Number(d!.pay)).toBe(100000);
      // the dashboard counts every placed order of the month
      expect(Number(d!.count)).toBe(3);
    });
  });

  it('the accountant sees every operator: orders, successes, refusals and pay', async () => {
    await asOwner(db, async (tx) => {
      await setupMonth(tx);
      await as(tx, U.accountant);
      const rows = await report(tx);
      const me = rows.find((r) => r.user_id === U.operator)!;
      expect(me).toMatchObject({ orders: 3, success: 1, refused: 1 });
      expect(Number(me.success_sum)).toBe(1000000);
      expect(Number(me.pay)).toBe(100000);
      expect(rows.map((r) => r.user_id)).toContain(U.operator2);
    });
  });

  it('a ROP sees only their room; an operator or logistics cannot open it', async () => {
    await asOwner(db, async (tx) => {
      await tx.q(`insert into public.rooms (name) values ('2-xona')`);
      await tx.q(
        `insert into public.users (login, full_name, role, room_id) values ('t-op3', 'Boshqa Operator', 'operator', (select id from public.rooms where name = '2-xona'))`,
      );
      await as(tx, U.rop);
      const names = (await report(tx)).map((r) => r.operator_name);
      expect(names).not.toContain('Boshqa Operator');
      expect(names.length).toBeGreaterThan(0);
      await as(tx, U.admin);
      expect((await report(tx)).map((r) => r.operator_name)).toContain('Boshqa Operator');
    });
    for (const uid of [U.operator, U.logistics]) {
      await asOwner(db, async (tx) => {
        await as(tx, uid);
        await expect(report(tx)).rejects.toThrow(/FORBIDDEN/);
      });
    }
  });
});
