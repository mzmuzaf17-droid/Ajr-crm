import type { Tx } from '@/lib/db/driver';

export type MonthlyDashboard = {
  month: string;
  leads: number;
  orders: number;
  placed_sum: number;
  delivered_sum: number | null;
  delivered: number | null;
  resolved: number | null;
  leads_ordered: number;
  leads_delivered: number | null;
  daily: { day: string; orders: number; placed_sum: number; delivered_sum: number | null }[];
};

export function retainedPercent(delivered: number | null, placed: number): number | null {
  return delivered === null || placed < 1 ? null : Math.round((1000 * delivered) / placed) / 10;
}

/** Same signed-in scope as the CRM. The date on an order is the date it was placed,
 * even if that order was later cancelled or returned. Unknown is not delivered. */
export async function loadMonthlyDashboard(tx: Tx, demo: boolean, now: Date): Promise<MonthlyDashboard> {
  const [row] = await tx.q<{ result: MonthlyDashboard }>(
    `with bounds as (
       select date_trunc('month', $2::timestamptz at time zone 'Asia/Tashkent')::date as first,
              ($2::timestamptz at time zone 'Asia/Tashkent')::date as today
     ), capability as (
       select $1::boolean or exists (
         select 1 from pg_catalog.pg_attribute
         where attrelid = 'public.orders'::regclass
           and attname = 'delivery_state' and not attisdropped
       ) as available
     ), placed as (
       select o.id, o.lead_id, o.total, (o.confirmed_at at time zone 'Asia/Tashkent')::date as day,
         case
           when o.status = 'canceled' then 'canceled'
           when $1::boolean then
             case row_number() over (order by o.confirmed_at, o.id) % 5
               when 0 then 'shipped' when 1 then 'refused' else 'delivered' end
           else to_jsonb(o)->>'delivery_state'
         end as outcome
       from public.orders o cross join bounds b
       where o.confirmed_at >= (b.first::timestamp at time zone 'Asia/Tashkent')
         and o.confirmed_at <= $2::timestamptz
     ), newly_arrived as (
       select l.id from public.leads l cross join bounds b
       where l.pipeline = 'lidlar' and l.created_at >= (b.first::timestamp at time zone 'Asia/Tashkent')
         and l.created_at <= $2::timestamptz
     ), daily as (
       select day, count(*)::int as n, sum(total)::bigint as placed_sum,
              sum(total) filter (where outcome = 'delivered')::bigint as delivered_sum
       from placed group by day
     )
     select jsonb_build_object(
       'month', to_char(b.first, 'YYYY-MM-DD'),
       'leads', (select count(*) from newly_arrived),
       'orders', (select count(*) from placed),
       'placed_sum', (select coalesce(sum(total),0)::bigint from placed),
       'delivered_sum', case when c.available then (select coalesce(sum(total),0)::bigint from placed where outcome = 'delivered') end,
       'delivered', case when c.available then (select count(*) from placed where outcome = 'delivered') end,
       'resolved', case when c.available then (select count(*) from placed where outcome in ('delivered','refused','returned','canceled')) end,
       'leads_ordered', (select count(distinct l.id) from newly_arrived l join placed p on p.lead_id = l.id),
       'leads_delivered', case when c.available then (
         select count(distinct l.id) from newly_arrived l join placed p on p.lead_id = l.id where p.outcome = 'delivered'
       ) end,
       'daily', (
         select jsonb_agg(jsonb_build_object('day', to_char(x.day, 'YYYY-MM-DD'), 'orders', coalesce(d.n, 0),
           'placed_sum', coalesce(d.placed_sum, 0),
           'delivered_sum', case when c.available then coalesce(d.delivered_sum, 0) end) order by x.day)
         from generate_series(b.first::timestamp, b.today::timestamp, interval '1 day') as x(day)
         left join daily d on d.day = x.day::date
       )
     ) as result
     from bounds b cross join capability c`,
    [demo, now.toISOString()],
  );
  return row!.result;
}
