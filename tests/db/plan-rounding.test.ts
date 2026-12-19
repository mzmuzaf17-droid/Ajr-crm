// U23 (docs/loyiha.md 15): "Bugun kerak" is rounded up to whole 1 000 so'm.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Driver, Tx } from '@/lib/db/driver';
import { DEMO_ROOM, DEMO_USERS as U } from '@/lib/db/seed-demo';
import { asUser, freshDb } from './helpers';

let db: Driver;
beforeAll(async () => {
  db = await freshDb();
});
afterAll(async () => {
  await db?.close();
});

interface Plan {
  plan: number;
  sold: number;
  remaining: number;
  days_left: number;
  today_needed: number;
}
const status = async (tx: Tx, day: string) =>
  (await tx.q<{ r: Plan }>('select public.plan_status($1, $2) as r', [U.operator, day]))[0]!.r;

describe('plan_status: today needed', () => {
  it('rounds the daily need up to 1 000 so‘m; plan and remaining stay exact', async () => {
    await asUser(db, U.rop, async (tx) => {
      await tx.q(`select public.set_room_workdays($1, '{1,2,3,4,5,6}')`, [DEMO_ROOM]);
      // March 2027, no orders yet. Mon 1 March → Mon–Sat to 31 March = 27 working days.
      await tx.q(`select public.set_plan($1, '2027-03-01', 10000001)`, [U.operator]);
      const p = await status(tx, '2027-03-01');
      expect(p).toMatchObject({ plan: 10000001, sold: 0, remaining: 10000001, days_left: 27 });
      expect(p.today_needed).toBe(371000); // 10 000 001 ÷ 27 = 370 370.4 → 371 000, not 370 371
    });
  });

  it('keeps an already round need as is', async () => {
    await asUser(db, U.rop, async (tx) => {
      await tx.q(`select public.set_room_workdays($1, '{1,2,3,4,5,6}')`, [DEMO_ROOM]);
      await tx.q(`select public.set_plan($1, '2027-03-01', 27000000)`, [U.operator]);
      expect((await status(tx, '2027-03-01')).today_needed).toBe(1000000);
      await tx.q(`select public.set_plan($1, '2027-03-01', 0)`, [U.operator]);
      expect((await status(tx, '2027-03-01')).today_needed).toBe(0);
    });
  });

  it('rounds up the whole remainder when no working day is left in the month', async () => {
    await asUser(db, U.rop, async (tx) => {
      await tx.q(`select public.set_room_workdays($1, '{1,2,3,4,5,6}')`, [DEMO_ROOM]);
      // Sunday 31 January 2027 is the last day and a day off.
      await tx.q(`select public.set_plan($1, '2027-01-01', 2200001)`, [U.operator]);
      const p = await status(tx, '2027-01-31');
      expect(p).toMatchObject({ days_left: 0, remaining: 2200001 });
      expect(p.today_needed).toBe(2201000);
    });
  });
});
