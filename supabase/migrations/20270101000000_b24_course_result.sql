-- B2.4, B2.5 (docs/loyiha.md 17): what the customer said in "Natija qo'ng'irog'i" is kept and counted, and a new sale
-- starts from the "Qayta sotuv" task itself. Only additions: no old row is changed.

/* ---- 1. the answer ---- */
-- The words of a complaint may be about health: they live only here, never in the history, exports or logs.
create table public.course_results (
  order_id uuid primary key references public.orders (id) on delete cascade,
  result text not null check (result in ('helped', 'not_yet', 'complaint')),
  note text check (length(note) <= 500),
  created_by uuid references public.users (id),
  created_at timestamptz not null default now(),
  check (result <> 'complaint' or note is not null)
);
alter table public.course_results enable row level security;
revoke all on public.course_results from public, anon, authenticated;
grant select on public.course_results to authenticated;
-- The policies of orders and leads decide who sees it.
create policy course_results_read on public.course_results for select to authenticated
  using (exists (select 1 from public.orders o join public.leads l on l.id = o.lead_id where o.id = order_id));

/* ---- 2. which tasks are these ---- */
-- set_order_delivery() writes both tasks in the transaction of the delivery: created_at = delivered_at ties them to the order.
create view public.v_course_tasks with (security_invoker = true) as
select t.id as task_id, o.id as order_id, o.lead_id,
  case when t.title like 'Natija qo‘ng‘irog‘i:%' then 'result' else 'resale' end as step
from public.tasks t
join public.orders o on o.lead_id = t.lead_id and o.delivered_at = t.created_at
  and o.status = 'confirmed' and o.delivery_state = 'delivered'
where t.kind = 'other' and t.done_at is null and t.canceled_at is null
  and (t.title like 'Natija qo‘ng‘irog‘i:%' or t.title like 'Qayta sotuv: kurs %');
revoke all on public.v_course_tasks from public, anon, authenticated;
grant select on public.v_course_tasks to authenticated;

/* ---- 3. the call ends with an answer ---- */
-- p: {result: helped | not_yet | complaint | no_answer, note?}
create function public.save_course_result(p_task uuid, p jsonb) returns jsonb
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

  if v_result = 'complaint' and u.role = 'operator' then
    select id into v_rop from public.users
    where role = 'rop' and is_active and room_id = l.room_id order by created_at, id limit 1;
    if v_rop is not null then
      insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
      values (l.id, 'other', 'Shikoyat: mijoz bilan gaplashing', now(), v_rop, u.id);
      perform app_private.event(l.id, u.id, 'task_created', null, null, 'Shikoyat: mijoz bilan gaplashing',
        jsonb_build_object('due_at', now(), 'to', v_rop));
    end if;
  end if;
  return jsonb_strip_nulls(jsonb_build_object('next_due_at', v_next, 'to_rop', v_rop is not null));
end
$$;
revoke execute on function public.save_course_result(uuid, jsonb) from public, anon;
grant execute on function public.save_course_result(uuid, jsonb) to authenticated;

-- The other ways to finish a task would lose the answer.
create function app_private.no_result_call(t public.tasks) returns void
language plpgsql stable set search_path = '' as $$
begin
  if exists (select 1 from public.v_course_tasks where task_id = t.id and step = 'result') then
    perform app_private.fail('NEED_COURSE_RESULT', 'Avval mijoz nima deganini belgilang. Sahifani yangilang.');
  end if;
end
$$;
revoke execute on function app_private.no_result_call(public.tasks) from public, anon, authenticated;

/* As in 20261201000200_v2_functions.sql, plus no_result_call(). */
create or replace function public.complete_task(p_task uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  t public.tasks := app_private.task_for_change(p_task);
begin
  perform app_private.no_result_call(t);
  if t.kind <> 'other' and exists (select 1 from public.leads where id = t.lead_id and app_private.is_open(stage)) then
    perform app_private.fail('NEED_RESULT', 'Avval qo‘ng‘iroq natijasini belgilang');
  end if;
  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  if t.lead_id is not null then
    perform app_private.event(t.lead_id, u.id, 'task_done', null, null, coalesce(t.title, t.kind::text));
  end if;
end
$$;

/* As in 20261225000000_u36_card.sql, plus no_result_call(). */
create or replace function public.close_task(p_task uuid, p jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  t public.tasks;
  l public.leads;
  v_lead uuid := (select lead_id from public.tasks where id = p_task);
  v_note text := left(nullif(trim(coalesce(p ->> 'note', '')), ''), 2000);
  v_next timestamptz := nullif(p ->> 'next_due_at', '')::timestamptz;
  v_stage public.lead_stage := nullif(p ->> 'stage', '')::public.lead_stage;
  v_data jsonb := coalesce(p -> 'data', '{}'::jsonb);
  v_result text := nullif(p ->> 'result', '');
  v_r jsonb := '{}'::jsonb;
begin
  if v_result not in ('talked', 'no_answer') then
    perform app_private.fail('BAD_RESULT', 'Natijani tanlang');
  end if;
  -- Same lock order as change_stage: customer (orders only), lead, task.
  if v_lead is not null then
    if v_stage = 'confirmed' then
      perform 1 from public.customers where id = (
        select customer_id from public.leads where id = v_lead and public.can_see_lead(v_lead)
      ) for update;
    end if;
    l := app_private.lead_for_change(v_lead);
  end if;
  t := app_private.task_for_change(p_task);
  perform app_private.no_result_call(t);
  if v_stage is not null and v_lead is null then
    perform app_private.fail('BAD_STAGE', 'Bu vazifa mijozga bog‘lanmagan');
  end if;

  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  if v_lead is not null then
    perform app_private.event(v_lead, u.id, 'task_done', null, null, coalesce(t.title, t.kind::text),
      nullif(jsonb_strip_nulls(jsonb_build_object('comment', v_note, 'result', v_result,
        'next', case when v_stage is null and app_private.is_open(l.stage) then v_next end)), '{}'::jsonb));
  end if;

  if v_stage is not null then
    -- "Boshqa" needs words: the closing comment is enough.
    if v_note is not null and v_data ->> 'reason' = 'other' and nullif(trim(coalesce(v_data ->> 'note', '')), '') is null then
      v_data := v_data || jsonb_build_object('note', v_note);
    end if;
    v_r := public.change_stage(v_lead, v_stage, v_data);
  elsif v_lead is not null and app_private.is_open(l.stage) then
    if v_next is null and not exists (
      select 1 from public.tasks where lead_id = v_lead and done_at is null and canceled_at is null
    ) then
      perform app_private.fail('NEED_NEXT', 'Keyingi qo‘ng‘iroq vaqtini tanlang');
    end if;
    if v_next is not null then
      if v_next < now() - interval '1 minute' then
        perform app_private.fail('DUE_PAST', 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
      end if;
      insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
      values (v_lead, case when l.stage = 'new' then 'call' else 'callback' end::public.task_kind, v_next,
        coalesce(l.owner_id, case when u.role = 'operator' then u.id end), u.id);
    end if;
    if t.kind <> 'other' then
      update public.leads set first_call_at = coalesce(first_call_at, now()), updated_at = now() where id = v_lead;
    end if;
  end if;
  return v_r || jsonb_strip_nulls(jsonb_build_object('next_due_at', v_next));
end
$$;

/* ---- 4. "Qayta sotuv": the new sale and the end of the task are one step ---- */
create function public.start_resale(p_task uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid := (select lead_id from public.v_course_tasks where task_id = p_task and step = 'resale');
  t public.tasks;
  v_r jsonb;
begin
  if v_lead is null or not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Qayta sotuv vazifasi topilmadi');
  end if;
  -- It locks the customer first; the old lead and the task come after it.
  v_r := public.create_baza_lead(jsonb_build_object('previous_lead_id', v_lead));
  t := app_private.task_for_change(p_task);
  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  perform app_private.event(v_lead, u.id, 'task_done', null, null, t.title);
  return v_r;
end
$$;
revoke execute on function public.start_resale(uuid) from public, anon;
grant execute on function public.start_resale(uuid) to authenticated;

/* ---- 5. the report ---- */
-- Orders delivered in [p_from, p_to] (Tashkent dates): how many customers were asked and what they said.
create function public.course_report(p_from date, p_to date, p_source uuid default null, p_product uuid default null)
returns jsonb language sql stable security invoker set search_path = '' as $$
  with x as materialized (
    select o.lead_id, o.created_by, l.product_id, r.result, r.note, r.created_at,
      (select c.full_name from public.customers c where c.id = l.customer_id) as customer
    from public.orders o
    join public.leads l on l.id = o.lead_id
    left join public.course_results r on r.order_id = o.id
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
revoke execute on function public.course_report(date, date, uuid, uuid) from public, anon;
grant execute on function public.course_report(date, date, uuid, uuid) to authenticated;
