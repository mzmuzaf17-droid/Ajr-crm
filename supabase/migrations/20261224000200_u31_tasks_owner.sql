-- U31 (docs/loyiha.md 15): close a task on the card without being forced to change the stage,
-- and show the ROP who worked with the client before handing the client over.

-- p: {note?, next_due_at?, stage?, data?}. data is the payload of change_stage.
-- An open lead always keeps an open task: closing the last one asks for the next call (or a new stage).
create function public.close_task(p_task uuid, p jsonb default '{}'::jsonb) returns jsonb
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
  v_r jsonb := '{}'::jsonb;
begin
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
  if v_stage is not null and v_lead is null then
    perform app_private.fail('BAD_STAGE', 'Bu vazifa mijozga bog‘lanmagan');
  end if;

  update public.tasks set done_at = now(), done_by = u.id where id = t.id;
  if v_lead is not null then
    perform app_private.event(v_lead, u.id, 'task_done', null, null, coalesce(t.title, t.kind::text),
      case when v_note is not null then jsonb_build_object('comment', v_note) end);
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
revoke execute on function public.close_task(uuid, jsonb) from public, anon;
grant execute on function public.close_task(uuid, jsonb) to authenticated;

-- A task the ROP or admin sets on a client belongs to that client's operator (before, nobody saw it as theirs).
create or replace function public.create_task(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_title text := nullif(trim(coalesce(p ->> 'title', '')), '');
  v uuid;
begin
  if v_title is null then
    perform app_private.fail('TITLE_REQUIRED', 'Vazifa nomini yozing');
  end if;
  if v_due is null then
    perform app_private.fail('DUE_REQUIRED', 'Vazifa vaqtini tanlang');
  end if;
  if v_lead is not null and not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
  values (v_lead, 'other', left(v_title, 200), v_due,
    case when u.role = 'operator' then u.id else (select owner_id from public.leads where id = v_lead) end, u.id)
  returning id into v;
  if v_lead is not null then
    perform app_private.event(v_lead, u.id, 'task_created', null, null, v_title, jsonb_build_object('due_at', v_due));
  end if;
  return v;
end
$$;

-- As before, plus an optional reason kept in the history.
drop function public.assign_leads(uuid[], uuid);
create function public.assign_leads(p_leads uuid[], p_operator uuid, p_reason text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  op public.users;
  n int;
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Lidni faqat ROP yoki admin biriktiradi');
  end if;
  select * into op from public.users where id = p_operator and is_active and role = 'operator';
  if not found then
    perform app_private.fail('BAD_OPERATOR', 'Operator topilmadi');
  end if;
  if u.role = 'rop' and op.room_id is distinct from u.room_id then
    perform app_private.fail('FORBIDDEN', 'Bu operator boshqa xonada');
  end if;
  if exists (select 1 from public.leads where id = any(p_leads) and not public.can_see_lead(id)) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  insert into public.lead_events (lead_id, actor_id, kind, note, data)
  select l.id, u.id, 'assigned', op.full_name, jsonb_build_object('from', l.owner_id, 'to', op.id)
    || jsonb_strip_nulls(jsonb_build_object('reason', left(nullif(btrim(coalesce(p_reason, '')), ''), 300)))
  from public.leads l where l.id = any(p_leads) and l.owner_id is distinct from op.id;
  update public.leads set owner_id = op.id, room_id = op.room_id, updated_at = now()
  where id = any(p_leads) and owner_id is distinct from op.id;
  get diagnostics n = row_count;
  update public.tasks set assignee_id = op.id
  where lead_id = any(p_leads) and done_at is null and canceled_at is null;
  return n;
end
$$;
revoke execute on function public.assign_leads(uuid[], uuid, text) from public, anon;
grant execute on function public.assign_leads(uuid[], uuid, text) to authenticated;

-- "Mas'ul xodim": who had the client and when (every lead of the client the caller may see), with the orders made then.
create function public.lead_owners(p_lead uuid)
returns table (lead_id uuid, user_id uuid, name text, since timestamptz, until timestamptz, reason text, orders jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_customer uuid;
begin
  if u.role not in ('rop', 'admin') then
    perform app_private.fail('FORBIDDEN', 'Bu faqat ROP yoki admin uchun');
  end if;
  select l.customer_id into v_customer from public.leads l where l.id = p_lead and public.can_see_lead(p_lead);
  if v_customer is null then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  return query
    with mine as (
      select l.* from public.leads l where l.customer_id = v_customer and public.can_see_lead(l.id)
    ), moves as (
      select e.lead_id as lead, e.id as ord, (e.data ->> 'from')::uuid as old, (e.data ->> 'to')::uuid as new,
        e.created_at as at, e.data ->> 'reason' as why, row_number() over (partition by e.lead_id order by e.id) as n
      from public.lead_events e join mine m on m.id = e.lead_id
      where e.kind = 'assigned' and e.data ? 'to'
    ), starts as (
      select v.lead, v.old as uid, m.created_at as at, null::text as why, 0::bigint as ord
        from moves v join mine m on m.id = v.lead where v.n = 1 and v.old is not null
      union all
      select v.lead, v.new, v.at, v.why, v.ord from moves v
      union all
      -- An operator who took the lead by working on it: no hand-over was written.
      select m.id, m.owner_id, coalesce(m.assigned_at, m.created_at), null, 9223372036854775807
        from mine m where m.owner_id is not null
          and m.owner_id is distinct from (select v.new from moves v where v.lead = m.id order by v.ord desc limit 1)
    ), periods as (
      select s.*, row_number() over (order by s.at, s.ord) as pid,
        coalesce(lead(s.at) over (partition by s.lead order by s.ord), case when s.lead <> p_lead then m.closed_at end) as till
      from starts s join mine m on m.id = s.lead
    ), sold as (
      -- Each order goes to one period: its author's, else the one it was made in.
      select o.id, o.confirmed_at, o.total, o.delivery_state,
        (select p.pid from periods p where p.lead = o.lead_id
          order by (p.uid = o.created_by) desc,
            (o.confirmed_at >= p.at and o.confirmed_at <= coalesce(p.till, 'infinity')) desc, p.at desc limit 1) as pid
      from public.orders o join mine m on m.id = o.lead_id where o.status = 'confirmed'
    )
    select p.lead, p.uid, s.full_name, p.at, p.till, p.why,
      (select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'at', o.confirmed_at, 'total', o.total, 'state', o.delivery_state,
          'items', (select jsonb_agg(jsonb_build_object('name', g.name, 'qty', i.qty) order by g.sort, g.name)
                      from public.order_items i join public.products g on g.id = i.product_id where i.order_id = o.id))
        order by o.confirmed_at desc), '[]'::jsonb) from sold o where o.pid = p.pid)
    from periods p join public.users s on s.id = p.uid
    order by (p.lead = p_lead) desc, p.at desc, p.ord desc;
end
$$;

-- "Kimga beramiz?": operators who can take the client, with their load and whether they know the client.
create function public.owner_candidates(p_lead uuid)
returns table (id uuid, name text, rop text, open_leads int, overdue int, sold_at timestamptz, worked boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  return query
    with known as (
      select o.user_id, max((x ->> 'at')::timestamptz) as sold
      from public.lead_owners(p_lead) o left join lateral jsonb_array_elements(o.orders) x on true
      group by o.user_id
    )
    select s.id, s.full_name,
      (select r.full_name from public.users r where r.room_id = s.room_id and r.role = 'rop' and r.is_active
        order by r.created_at, r.id limit 1),
      (select count(*)::int from public.leads l where l.owner_id = s.id and app_private.is_open(l.stage)),
      (select count(*)::int from public.tasks t
        where t.assignee_id = s.id and t.done_at is null and t.canceled_at is null and t.due_at < now()),
      k.sold, k.user_id is not null
    from public.users s left join known k on k.user_id = s.id
    where s.is_active and s.role = 'operator' and (u.role = 'admin' or s.room_id = u.room_id)
      and s.id is distinct from (select owner_id from public.leads where leads.id = p_lead)
    order by (k.user_id is not null) desc, 4, s.full_name;
end
$$;
revoke execute on function public.lead_owners(uuid), public.owner_candidates(uuid) from public, anon;
grant execute on function public.lead_owners(uuid), public.owner_candidates(uuid) to authenticated;
