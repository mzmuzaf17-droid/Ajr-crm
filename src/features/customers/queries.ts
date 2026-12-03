import 'server-only';
import type { Tx } from '@/lib/db';
import { where, type LeadFilter } from '@/features/leads/queries';
import type { Stage } from '@/lib/labels';

export interface CustomerRow {
  customer_id: string;
  full_name: string;
  phone_masked: string;
  region: string | null;
  lead_id: string;
  stage: Stage;
  updated: Date;
  leads: number;
  orders: number;
  last_order: Date | null;
}

export function baseFilter(raw: Record<string, string | string[] | undefined>) {
  const page = typeof raw.sahifa === 'string' && /^\d{1,6}$/.test(raw.sahifa) ? Number(raw.sahifa) : 1;
  return {
    q: typeof raw.q === 'string' ? raw.q.trim().slice(0, 60) : '',
    onlyBuyers: raw.tur === 'xaridor',
    months: typeof raw.oy === 'string' && ['5', '6', '12'].includes(raw.oy) ? Number(raw.oy) : 0,
    page: Math.max(1, page),
  };
}

const SIZE = 30;
export async function listCustomers(tx: Tx, filter: ReturnType<typeof baseFilter>) {
  const params: unknown[] = [];
  const leadFilter: LeadFilter = filter.q ? { q: filter.q } : {};
  const condition = where(leadFilter, params);
  if (filter.months) params.push(filter.months);
  const having = filter.months
    ? `having max(confirmed_at) filter (where order_id is not null) <= now() - make_interval(months => $${params.length}::int)`
    : filter.onlyBuyers
      ? 'having count(order_id) > 0'
      : '';
  // The invoker-security view applies exactly the same RLS as Lidlar. A customer
  // is never exposed through a lead or order this operator cannot already see.
  const source = `with visible as (
    select id, customer_id, full_name, phone_masked, region, stage, created_at, order_id, confirmed_at
    from public.v_leads ${condition}
  ), grouped as (
    select customer_id, count(*)::int as leads, count(order_id)::int as orders, max(confirmed_at) filter (where order_id is not null) as last_order
    from visible group by customer_id ${having}
  )`;
  const [[count], rows] = await Promise.all([
    tx.q<{ n: number }>(`${source} select count(*)::int as n from grouped`, params),
    tx.q<CustomerRow>(
      `${source}, latest as (
       select distinct on (customer_id) id as lead_id, customer_id, full_name, phone_masked, region, stage,
         created_at as updated
       from visible order by customer_id, created_at desc, id desc
     )
     select latest.*, grouped.leads, grouped.orders, grouped.last_order from latest join grouped using(customer_id)
     order by updated desc, lead_id desc limit ${SIZE} offset ${(filter.page - 1) * SIZE}`,
      params,
    ),
  ]);
  return { rows, total: count?.n ?? 0, pages: Math.max(1, Math.ceil((count?.n ?? 0) / SIZE)) };
}

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function customerHistory(tx: Tx, id: string) {
  if (!UUID.test(id)) return [];
  return tx.q<{
    id: string;
    full_name: string;
    phone_masked: string;
    source_name: string;
    stage: Stage;
    product_name: string | null;
    created_at: Date;
    order_total: number | null;
    pipeline: 'lidlar' | 'baza';
  }>(
    `select id, full_name, phone_masked, source_name, stage, product_name, created_at, order_total, pipeline
     from public.v_leads where customer_id=$1 order by created_at desc, id desc limit 50`,
    [id],
  );
}

export interface CustomerBaseContext {
  customer_id: string;
  order_lead_id: string | null;
  ordered_at: Date | null;
  order_total: number | null;
  ordered_products: string | null;
  followup_id: string | null;
  followup_stage: Stage | null;
  followup_due: Date | null;
}

/** Visible orders and an open Baza card for an already authorized set of customer IDs. */
export async function customerBaseContext(tx: Tx, ids: readonly string[]) {
  const safe = ids.filter((id) => UUID.test(id));
  if (!safe.length) return [];
  return tx.q<CustomerBaseContext>(
    `with visible_customers as (
       select distinct customer_id from public.v_leads where customer_id = any($1::uuid[])
     )
     select c.customer_id, purchase.id as order_lead_id, purchase.confirmed_at as ordered_at,
       purchase.order_total, products.names as ordered_products,
       followup.id as followup_id, followup.stage as followup_stage, followup.next_due as followup_due
     from visible_customers c
     left join lateral (
       select id, order_id, confirmed_at, order_total from public.v_leads
       where customer_id = c.customer_id and order_id is not null
       order by confirmed_at desc nulls last, id desc limit 1
     ) purchase on true
     left join lateral (
       select string_agg(p.name, ' · ' order by p.name) as names
       from public.order_items i join public.products p on p.id = i.product_id
       where i.order_id = purchase.order_id
     ) products on true
     left join lateral (
       select id, stage, next_due from public.v_leads
       where customer_id = c.customer_id and pipeline = 'baza' and is_open
       order by next_due asc nulls last, updated_at desc, id desc limit 1
     ) followup on true`,
    [safe],
  );
}
