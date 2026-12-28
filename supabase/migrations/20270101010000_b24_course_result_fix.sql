-- B2.4 (docs/loyiha.md 17), after the review: a complaint written by the admin reaches the ROP too, one from a room without
-- a ROP reaches the admin, and an answer given before Uspeshka was taken back does not count for the new delivery.

-- The answer of the delivery that stands now.
create view public.v_course_results with (security_invoker = true) as
select r.order_id, r.result, r.note, r.created_by, r.created_at
from public.course_results r
join public.orders o on o.id = r.order_id and o.delivery_state = 'delivered' and r.created_at >= o.delivered_at;
revoke all on public.v_course_results from public, anon, authenticated;
grant select on public.v_course_results to authenticated;

/* As in 20270101000000_b24_course_result.sql, but for who gets the complaint. */
create or replace function public.save_course_result(p_task uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid := (select lead_id from public.tasks where id = p_task);
  l public.leads;
  t public.tasks;
  v_order uuid;
  v_result text := coalesce(p ->> 'result', '');
  v_note text := nullif(btrim(coalesce(p ->> 'note', '')), '');
  v_tries int;
  v_next timestamptz;
  v_rop uuid;
  v_who uuid;
begin
  if v_lead is null then
    perform app_private.fail('NOT_FOUND', 'Vazifa topilmadi');
  end if;
  -- Lock order: customer, lead, task.
  l := app_private.lead_for_change(v_lead);
  t := app_private.task_for_change(p_task);
  select order_id into v_order from public.v_course_tasks where task_id = t.id and step = 'result';
  if v_order is null then
    perform app_private.fail('NOT_RESULT_CALL', 'Bu natija qo‘ng‘irog‘i emas');
  end if;
  if v_result not in ('helped', 'not_yet', 'complaint', 'no_answer') then
    perform app_private.fail('BAD_RESULT', 'Natijani tanlang');
  end if;
  if v_result = 'complaint' and v_note is null then
    perform app_private.fail('NOTE_REQUIRED', 'Shikoyatni qisqa yozing');
  end if;
  if length(v_note) > 500 then
    perform app_private.fail('NOTE_LONG', 'Izoh 500 belgidan oshmasin');
  end if;

  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  if v_result = 'no_answer' then
    -- Tomorrow again; after the third time the customer is left alone.
    select count(*) into v_tries from public.tasks
    where lead_id = l.id and created_at = t.created_at and title = t.title and done_at is not null;
    if v_tries < 3 then
      v_next := app_private.at_ten((now() at time zone 'Asia/Tashkent')::date + 1);
      insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by, created_at)
      values (l.id, 'other', t.title, v_next, t.assignee_id, t.created_by, t.created_at);
    end if;
  else
    insert into public.course_results (order_id, result, note, created_by) values (v_order, v_result, v_note, u.id)
    on conflict (order_id) do update set result = excluded.result, note = excluded.note,
      created_by = excluded.created_by, created_at = now();
  end if;
  perform app_private.event(l.id, u.id, 'task_done', null, null, t.title, jsonb_strip_nulls(jsonb_build_object(
    'result', case when v_result = 'no_answer' then 'no_answer' else 'talked' end, 'next', v_next)));

  if v_result = 'complaint' and u.role <> 'rop' then
    select id into v_rop from public.users
    where role = 'rop' and is_active and room_id = l.room_id order by created_at, id limit 1;
    -- A room without a ROP: the admin, unless the admin wrote it.
    v_who := coalesce(v_rop, (select id from public.users
      where role = 'admin' and is_active and u.role <> 'admin' order by created_at, id limit 1));
    if v_who is not null then
      insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
      values (l.id, 'other', 'Shikoyat: mijoz bilan gaplashing', now(), v_who, u.id);
      perform app_private.event(l.id, u.id, 'task_created', null, null, 'Shikoyat: mijoz bilan gaplashing',
        jsonb_build_object('due_at', now(), 'to', v_who));
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('next_due_at', v_next, 'to_rop', v_rop is not null));
end
$$;

/* As in 20270101000000_b24_course_result.sql, but over v_course_results. */
create or replace function public.course_report(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with x as materialized (
    select o.lead_id, o.created_by, l.product_id, r.result, r.note, r.created_at,
      (select c.full_name from public.customers c where c.id = l.customer_id) as customer
    from public.orders o
    join public.leads l on l.id = o.lead_id
    left join public.v_course_results r on r.order_id = o.id
    where o.status = 'confirmed' and o.delivery_state = 'delivered'
      and o.delivered_at >= (p_from::timestamp at time zone 'Asia/Tashkent')
      and o.delivered_at < ((p_to + 1)::timestamp at time zone 'Asia/Tashkent')
      and (p_source is null or l.source_id = p_source)
      and (p_product is null or l.product_id = p_product)
  ),
  g as (
    select 'total' as dim, null::uuid as key, x.result from x
    union all select 'operator', created_by, result from x
    union all select 'product', product_id, result from x
  ),
  a as (
    select dim, case dim
        when 'total' then 'Jami'
        when 'operator' then coalesce((select full_name from public.users where id = key), 'Noma’lum')
        else coalesce((select name from public.products where id = key), 'Mahsulot tanlanmagan')
      end as name,
      count(*)::int as delivered, count(result)::int as asked,
      count(*) filter (where result = 'helped')::int as helped,
      count(*) filter (where result = 'not_yet')::int as not_yet,
      count(*) filter (where result = 'complaint')::int as complaints
    from g group by dim, key
  )
  select jsonb_build_object(
    'totals', coalesce((select to_jsonb(a) - 'dim' from a where dim = 'total'),
      '{"name": "Jami", "delivered": 0, "asked": 0, "helped": 0, "not_yet": 0, "complaints": 0}'::jsonb),
    'by_operator', coalesce((select jsonb_agg(to_jsonb(a) - 'dim' order by delivered desc, name) from a where dim = 'operator'), '[]'::jsonb),
    'by_product', coalesce((select jsonb_agg(to_jsonb(a) - 'dim' order by delivered desc, name) from a where dim = 'product'), '[]'::jsonb),
    'last_complaints', coalesce((select jsonb_agg(to_jsonb(c) order by c.at desc) from (
      select x.lead_id, x.customer, x.note, x.created_at as at,
        (select name from public.products where id = x.product_id) as product
      from x where x.result = 'complaint' order by x.created_at desc limit 10) c), '[]'::jsonb)
  )
$$;
