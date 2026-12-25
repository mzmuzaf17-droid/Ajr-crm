-- B4.1 (docs/loyiha.md 17), Muzaffar 2026-12-25: a ROP reads the ad spend and its report too; only the admin writes.
-- Spend is not split by room, so the report counts the leads of the whole company for both.
create policy ad_spend_read_rop on public.ad_spend for select to authenticated
  using ((select public.current_app_role()) = 'rop');

create or replace function public.ad_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_result jsonb;
  v_from timestamptz := p_from::timestamp at time zone 'Asia/Tashkent';
  v_to timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Tashkent';
begin
  if (app_private.require_user()).role not in ('admin', 'rop') then
    perform app_private.fail('FORBIDDEN', 'Reklama hisoboti faqat ROP va admin uchun');
  end if;
  with sp as (
    select source_id, sum(amount)::bigint as spend, count(*) as spend_days
    from public.ad_spend where day between p_from and p_to group by source_id
  ),
  ld as (
    select l.source_id, count(*) as leads,
      count(o.id) as confirmed, coalesce(sum(o.total), 0)::bigint as confirmed_sum,
      count(o.id) filter (where o.delivery_state = 'delivered') as delivered,
      coalesce(sum(o.total) filter (where o.delivery_state = 'delivered'), 0)::bigint as delivered_sum,
      count(o.id) filter (where o.delivery_state is null or o.delivery_state = 'with_courier') as waiting
    from public.leads l
    left join public.orders o on o.lead_id = l.id and o.status = 'confirmed'
    where l.created_at >= v_from and l.created_at < v_to and l.pipeline = 'lidlar'
    group by l.source_id
  ),
  s as (
    select src.id, src.name, coalesce(sp.spend, 0) as spend, coalesce(sp.spend_days, 0) as spend_days,
      coalesce(ld.leads, 0) as leads, coalesce(ld.confirmed, 0) as confirmed,
      coalesce(ld.confirmed_sum, 0) as confirmed_sum, coalesce(ld.delivered, 0) as delivered,
      coalesce(ld.delivered_sum, 0) as delivered_sum, coalesce(ld.waiting, 0) as waiting
    from public.sources src
    left join sp on sp.source_id = src.id
    left join ld on ld.source_id = src.id
    where sp.source_id is not null or ld.source_id is not null
  ),
  t as (
    select paid, coalesce(sum(spend), 0)::bigint as spend, coalesce(sum(leads), 0)::bigint as leads,
      coalesce(sum(confirmed), 0)::bigint as confirmed, coalesce(sum(confirmed_sum), 0)::bigint as confirmed_sum,
      coalesce(sum(delivered), 0)::bigint as delivered, coalesce(sum(delivered_sum), 0)::bigint as delivered_sum,
      coalesce(sum(waiting), 0)::bigint as waiting
    from (values (true), (false)) v (paid)
    left join s on s.spend > 0 or not v.paid
    group by paid
  )
  select jsonb_build_object(
    'days', p_to - p_from + 1,
    'rows', coalesce((
      select jsonb_agg(app_private.ad_line(id, name, spend, spend_days, leads, confirmed, confirmed_sum, delivered,
        delivered_sum, waiting) order by spend desc, leads desc, name) from s), '[]'::jsonb),
    'paid', (select app_private.ad_line(null, 'Reklama jami', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where paid),
    'all', (select app_private.ad_line(null, 'Hamma manbalar', spend, 0, leads, confirmed, confirmed_sum, delivered,
      delivered_sum, waiting) from t where not paid)
  ) into v_result;
  return v_result;
end
$$;
