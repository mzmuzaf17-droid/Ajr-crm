import 'server-only';
import type { Tx } from '@/lib/db/driver';
import type { LostReason, Stage } from '@/lib/labels';
import type { CallCell } from './call-times';

export type ReportPipeline = 'lidlar' | 'baza' | null;

export interface Row {
  name: string;
  leads: number;
  contacted: number;
  confirmed: number;
  sum: number;
}
interface Report {
  funnel: { leads: number; called: number; contacted: number; confirmed: number; confirmed_sum: number };
  stages: Partial<Record<Stage, number>>;
  by_source: Row[];
  by_product: Row[];
  reasons: { reason: LostReason; count: number }[];
  no_answer_now: number;
  avg_first_call_min: number | null;
  avg_confirm_days: number | null;
  orders_in_period: { count: number; sum: number };
  daily: { day: string; leads: number; orders: number }[];
}

// These queries execute under the signed-in role, like the previous SQL functions.
// The card cohort uses creation date; the orders series uses confirmation date.
export async function readReport(
  tx: Tx,
  from: string,
  to: string,
  source: string | null,
  product: string | null,
  pipeline: ReportPipeline,
) {
  const [row] = await tx.q<{ a: Report }>(
    `  with c as (
    select created_at, stage, first_call_at, contacted_at, confirmed_at, order_total, lost_reason, source_name, product_name
    from public.v_leads
    where created_at >= ($1::date::timestamp at time zone 'Asia/Tashkent')
      and created_at < (($2::date + 1)::timestamp at time zone 'Asia/Tashkent')
      and ($3::uuid is null or source_id = $3::uuid)
      and ($4::uuid is null or product_id = $4::uuid)
      and ($5::text is null or pipeline = $5::text)
  ),
  o as (
    select o.confirmed_at, o.total from public.v_orders o join public.leads l on l.id = o.lead_id
    where o.confirmed_at >= ($1::date::timestamp at time zone 'Asia/Tashkent')
      and o.confirmed_at < (($2::date + 1)::timestamp at time zone 'Asia/Tashkent')
      and ($3::uuid is null or o.source_id = $3::uuid)
      and ($4::uuid is null or o.product_id = $4::uuid)
      and ($5::text is null or l.pipeline = $5::text)
  ),
  daily_cards as (
    select (created_at at time zone 'Asia/Tashkent')::date as day, count(*) as n from c group by 1
  ),
  daily_orders as (
    select (confirmed_at at time zone 'Asia/Tashkent')::date as day, count(*) as n from o group by 1
  )
  select jsonb_build_object(
    'funnel', jsonb_build_object(
      'leads', (select count(*) from c),
      'called', (select count(*) from c where first_call_at is not null),
      'contacted', (select count(*) from c where contacted_at is not null),
      'confirmed', (select count(*) from c where confirmed_at is not null),
      'confirmed_sum', (select coalesce(sum(order_total), 0) from c where confirmed_at is not null)
    ),
    'stages', coalesce((select jsonb_object_agg(stage, n) from (select stage, count(*) as n from c group by stage) x), '{}'::jsonb),
    'by_source', coalesce((
      select jsonb_agg(jsonb_build_object('name', source_name, 'leads', n, 'contacted', ct, 'confirmed', cf, 'sum', s) order by n desc)
      from (select source_name, count(*) as n, count(contacted_at) as ct, count(confirmed_at) as cf, coalesce(sum(order_total), 0) as s
            from c group by source_name) x
    ), '[]'::jsonb),
    'by_product', coalesce((
      select jsonb_agg(jsonb_build_object('name', coalesce(product_name, 'Tanlanmagan'), 'leads', n, 'contacted', ct, 'confirmed', cf, 'sum', s) order by n desc)
      from (select product_name, count(*) as n, count(contacted_at) as ct, count(confirmed_at) as cf, coalesce(sum(order_total), 0) as s
            from c group by product_name) x
    ), '[]'::jsonb),
    'reasons', coalesce((
      select jsonb_agg(jsonb_build_object('reason', lost_reason, 'count', n) order by n desc)
      from (select lost_reason, count(*) as n from c where lost_reason is not null group by lost_reason) x
    ), '[]'::jsonb),
    'no_answer_now', (select count(*) from c where stage = 'no_answer'),
    'avg_first_call_min', (select round(avg(extract(epoch from first_call_at - created_at)) / 60) from c where first_call_at is not null),
    'avg_confirm_days', (select round((avg(extract(epoch from confirmed_at - created_at)) / 86400)::numeric, 1) from c where confirmed_at is not null),
    'orders_in_period', jsonb_build_object('count', (select count(*) from o), 'sum', (select coalesce(sum(total), 0) from o)),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'leads', coalesce(nl, 0), 'orders', coalesce(no, 0)) order by d)
      from (
        select d::date as d,
          dc.n as nl, od.n as no
        from generate_series($1::date::timestamp, $2::date::timestamp, interval '1 day') d
        left join daily_cards dc on dc.day = d::date
        left join daily_orders od on od.day = d::date
      ) x
    ), '[]'::jsonb)
  ) as a`,
    [from, to, source, product, pipeline],
  );
  return row!.a;
}

// The heatmap retains its independent 90-day window but honors the same section/source/product filters.
export async function readCallTimes(tx: Tx, source: string | null, product: string | null, pipeline: ReportPipeline) {
  const [row] = await tx.q<{ r: { cells: CallCell[] } }>(
    `  with calls as (
    select
      extract(isodow from e.created_at at time zone 'Asia/Tashkent')::int as dow,
      extract(hour from e.created_at at time zone 'Asia/Tashkent')::int as hour,
      e.to_stage not in ('no_answer', 'invalid') as picked,
      e.to_stage = 'confirmed' as sold
    from public.lead_events e join public.leads l on l.id = e.lead_id
    where e.kind in ('stage', 'order') and e.actor_id is not null
      and e.to_stage is distinct from 'new'
      and coalesce(e.data ->> 'reason', '') <> 'duplicate'
      and ($1::uuid is null or l.source_id = $1::uuid)
      and ($2::uuid is null or l.product_id = $2::uuid)
      and ($3::text is null or l.pipeline = $3::text)
      and e.created_at >= (((now() at time zone 'Asia/Tashkent')::date - 89)::timestamp at time zone 'Asia/Tashkent')
      and e.created_at < (((now() at time zone 'Asia/Tashkent')::date + 1)::timestamp at time zone 'Asia/Tashkent')
  )
  select jsonb_build_object('cells', coalesce((
    select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'calls', n, 'picked', p, 'sold', s) order by dow, hour)
    from (select dow, hour, count(*)::int as n, count(*) filter (where picked)::int as p, count(*) filter (where sold)::int as s
          from calls group by dow, hour) x
  ), '[]'::jsonb)) as r`,
    [source, product, pipeline],
  );
  return row!.r.cells;
}
