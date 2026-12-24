import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { leadCard, listLeads, neighbours, orderStart } from '@/features/leads/queries';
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
      // A new lead has its call task; three more open tasks: the card shows them all, the soonest first (U31).
      for (const h of [3, 1, 2])
        await tx.q('select public.create_task($1)', [
          { lead_id: lead, title: `Vazifa ${h}`, due_at: new Date(Date.now() + h * 3600_000).toISOString() },
        ]);
      const card = await leadCard(tx, lead);
      expect(card?.lead.id).toBe(lead);
      expect(card?.events.length).toBeGreaterThan(0);
      expect(card?.events[0]!.created_at).toBeInstanceOf(Date);
      expect(card?.tasks).toHaveLength(4);
      expect(card?.tasks[0]!.due_at).toBeInstanceOf(Date);
      const due = card!.tasks.map((t) => t.due_at.getTime());
      expect(due).toEqual([...due].sort((a, b) => a - b));
      expect(card?.items).toEqual([]);
      expect(card?.order).toBeNull();
      expect(card?.orders).toEqual([]);
    });
  });

  it('lists all orders of the customer, newest first, with products and the delivery state (U31)', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const products = await tx.q<{ id: string; name: string }>(
        'select id, name from public.products where is_active order by sort, name limit 2',
      );
      const ids: string[] = [];
      for (const total of [950_000, 1_200_000]) {
        const [created] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
          { full_name: 'Zakazlar sinov', phone: '97 004 51 78' },
        ]);
        const id = created!.r.id;
        ids.push(id);
        await tx.q('select public.change_stage($1, $2, $3)', [
          id,
          'confirmed',
          { order: { total, items: products.map((p, i) => ({ product_id: p.id, qty: i + 1 })) } },
        ]);
      }
      const card = await leadCard(tx, ids[1]!);
      expect(card!.orders.map((o) => o.lead_id)).toContain(ids[0]);
      expect(card!.orders.map((o) => o.total).sort()).toEqual([1_200_000, 950_000].sort());
      const at = card!.orders.map((o) => o.at.getTime());
      expect(at).toEqual([...at].sort((a, b) => b - a));
      expect(card!.orders[0]!.items).toEqual(products.map((p, i) => ({ name: p.name, qty: i + 1 })));
      expect(card!.orders[0]!.delivery_state).toBeNull();
    });
  });

  it('gives the order window its data: product, ready address, the last address and unasked questions (U31)', async () => {
    await asUser(db, DEMO_USERS.operator, async (tx) => {
      const [p] = await tx.q<{ id: string }>(
        'select id from public.products where is_active order by sort, name limit 1',
      );
      const make = async () => {
        const [r] = await tx.q<{ r: { id: string } }>('select public.create_lead($1) as r', [
          { full_name: 'Manzil sinov', phone: '97 004 51 79', product_id: p!.id },
        ]);
        return r!.r.id;
      };
      const first = await make();
      const empty = await orderStart(tx, first);
      expect(empty).toMatchObject({ name: 'Manzil sinov', product_id: p!.id, address: '', before: null });
      expect(empty!.ask).toEqual(['allergiya', 'surunkali kasallik', 'homiladorlik, emizish']);
      await tx.q('select public.change_stage($1, $2, $3)', [
        first,
        'confirmed',
        { order: { address: 'Chilonzor 5-uy', items: [{ product_id: p!.id, qty: 2, price: 800_000 }] } },
      ]);
      const second = await make();
      expect(await orderStart(tx, second)).toMatchObject({ before: 'Chilonzor 5-uy' });
      expect(await orderStart(tx, '00000000-0000-4000-8000-000000000000')).toBeNull();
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
