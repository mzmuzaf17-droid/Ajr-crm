// MVP step 9 (docs/loyiha.md 17): order path Yangi → Tasdiqlandi (ROP) → Kuryerga topshirildi → Muvaffaqiyatli | Rad etildi (logistics).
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
let n = 0;
/** As the operator: a lead with an order (status "Yangi"). */
async function order(tx: Tx) {
  await as(tx, U.operator);
  const [l] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
    { full_name: 'Buyurtmachi', phone: `+99893888${String(++n).padStart(4, '0')}` },
  ]);
  const lead = l!.r.id;
  const [p] = await tx.q<{ id: string }>('select id from public.products where is_active order by sort limit 1');
  await tx.q(`select public.change_stage($1, 'confirmed', $2)`, [
    lead,
    { order: { total: 400000, items: [{ product_id: p!.id, qty: 1 }], course_days: 30 } },
  ]);
  const [o] = await tx.q<{ id: string }>('select id from public.order_list($1)', [lead]);
  return { lead, id: o!.id };
}
/** An expected error inside one transaction, which then goes on. */
async function fails(tx: Tx, sql: string, params: unknown[], re: RegExp) {
  await tx.q('savepoint f');
  await expect(tx.q(sql, params)).rejects.toThrow(re);
  await tx.q('rollback to savepoint f');
}
const row = async (tx: Tx, lead: string) =>
  (await tx.q<Record<string, unknown>>('select * from public.order_list($1)', [lead]))[0]!;
const stage = async (tx: Tx, lead: string) =>
  (
    await tx.q<{ stage: string; lost_note: string | null }>(
      'select stage::text, lost_note from public.v_leads where id = $1',
      [lead],
    )
  )[0];

describe('operator creates the order', () => {
  it('with course days; the lead goes to "Buyurtma"; the order is "Yangi"', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      expect(await row(tx, o.lead)).toMatchObject({ status: 'confirmed', course_days: 30, total: 400000 });
      expect(await stage(tx, o.lead)).toMatchObject({ stage: 'confirmed' });
    });
  });

  it('course days are required', async () => {
    await asOwner(db, async (tx) => {
      await as(tx, U.operator);
      const [l] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
        { full_name: 'Kunsiz', phone: '+998938889999' },
      ]);
      const [p] = await tx.q<{ id: string }>('select id from public.products limit 1');
      await expect(
        tx.q(`select public.change_stage($1, 'confirmed', $2)`, [
          l!.r.id,
          { order: { total: 1000, items: [{ product_id: p!.id, qty: 1 }] } },
        ]),
      ).rejects.toThrow(/COURSE_REQUIRED/);
    });
  });

  it('the operator cannot change the order status', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      await fails(tx, 'select public.order_approve($1)', [o.id], /FORBIDDEN/);
    });
  });
});

describe('ROP approves, logistics delivers', () => {
  it('the full successful path; the lead follows; each step keeps who and when', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      await as(tx, U.rop);
      await tx.q('select public.order_approve($1)', [o.id]);
      await fails(tx, 'select public.order_approve($1)', [o.id], /BAD_STATUS/);
      await fails(tx, 'select public.order_hand($1, $2)', [o.id, U.courier], /FORBIDDEN/);

      await as(tx, U.logistics);
      expect((await tx.q('select id from public.order_list() where id = $1', [o.id])).length).toBe(1);
      expect(await tx.q('select full_name from public.courier_list()')).toEqual([{ full_name: 'Jasur Kuryer' }]);
      await fails(tx, 'select public.order_hand($1, $2)', [o.id, U.operator], /BAD_COURIER/);
      await tx.q('select public.order_hand($1, $2)', [o.id, U.courier]);

      await as(tx, U.courier);
      expect((await tx.q('select id from public.order_list() where id = $1', [o.id])).length).toBe(1);
      await fails(tx, `select public.order_close($1, 'success', null)`, [o.id], /FORBIDDEN/);

      await as(tx, U.logistics);
      await tx.q(`select public.order_close($1, 'success', null)`, [o.id]);
      await as(tx, U.operator);
      expect(await row(tx, o.lead)).toMatchObject({
        status: 'success',
        approved_by_name: 'Bobur Aliyev',
        handed_by_name: 'Sardor Logist',
        courier_name: 'Jasur Kuryer',
        closed_by_name: 'Sardor Logist',
      });
      expect(await stage(tx, o.lead)).toMatchObject({ stage: 'success' });
      await as(tx, U.accountant);
      expect((await tx.q('select id from public.order_list() where id = $1', [o.id])).length).toBe(1);
    });
  });

  it('refused needs a reason; the lead becomes "Rad etildi" with it', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      await as(tx, U.rop);
      await tx.q('select public.order_approve($1)', [o.id]);
      await as(tx, U.logistics);
      await fails(tx, `select public.order_close($1, 'success', null)`, [o.id], /BAD_STATUS/);
      await tx.q('select public.order_hand($1, $2)', [o.id, U.courier]);
      await fails(tx, `select public.order_close($1, 'refused', ' ')`, [o.id], /REASON_REQUIRED/);
      await tx.q(`select public.order_close($1, 'refused', 'Mijoz uyda yo‘q')`, [o.id]);
      await as(tx, U.operator);
      expect(await stage(tx, o.lead)).toMatchObject({ stage: 'refused', lost_note: 'Mijoz uyda yo‘q' });
      expect(await row(tx, o.lead)).toMatchObject({ status: 'refused', refuse_reason: 'Mijoz uyda yo‘q' });
    });
  });

  it('a ROP of another room cannot approve', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      await tx.q(`select set_config('role', 'postgres', true)`);
      const [room] = await tx.q<{ id: string }>(`insert into public.rooms (name) values ('2-xona') returning id`);
      const [u] = await tx.q<{ id: string }>(
        `insert into public.users (login, full_name, role, room_id) values ('t-rop2', 'Boshqa ROP', 'rop', $1) returning id`,
        [room!.id],
      );
      await as(tx, u!.id);
      await fails(tx, 'select public.order_approve($1)', [o.id], /NOT_FOUND|FORBIDDEN/);
    });
  });

  it('once approved, even the admin cannot move the lead back', async () => {
    await asOwner(db, async (tx) => {
      const o = await order(tx);
      await as(tx, U.admin);
      await tx.q('select public.order_approve($1)', [o.id]);
      await expect(
        tx.q(`select public.change_stage($1, 'callback', '{"due_at":"2030-01-01T10:00:00Z"}')`, [o.lead]),
      ).rejects.toThrow(/ORDER_LOCKED/);
    });
  });
});
