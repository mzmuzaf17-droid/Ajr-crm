-- B2.3 (docs/loyiha.md 4.6): three price tables, Standard, Lead and Baza. The order window fills in the table's sum; the
-- operator may write another one, and the ROP sees how far it is from the table. Only additions.

/* ---- 1. the table ---- */
-- totals: the sum of 2, 3, 4, 5 and 6 pieces; above: one piece from the 7th on. One piece costs what the product costs.
insert into public.settings (key, value) values ('prices', '{
  "standard": {"totals": [600000, 900000, 1000000, 1200000, 1400000], "above": 230000},
  "lead": {"totals": [700000, 1000000, 1200000, 1350000, 1500000], "above": 250000},
  "baza": {"totals": [550000, 800000, 950000, 1150000, 1350000], "above": 225000}
}') on conflict (key) do nothing;

create or replace function app_private.table_price(p_format text, p_qty bigint) returns bigint
language sql stable set search_path = '' as $$
  select case when p_qty between 2 and 6 then (t -> 'totals' ->> (p_qty - 2)::int)::bigint
              when p_qty > 6 then p_qty * (t ->> 'above')::bigint end
  from (select app_private.setting('prices') -> p_format as t) x
$$;

create or replace function public.admin_set_prices(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_new jsonb := '{}';
  v_format text;
  v_name text;
  v_totals jsonb;
  v_all jsonb;
  v_one bigint;
  v_sum numeric;
  v_before numeric;
begin
  select coalesce(min(price), 0) into v_one from public.products where is_active and price > 0;
  foreach v_format in array array['standard', 'lead', 'baza'] loop
    v_name := initcap(v_format);
    v_totals := p -> v_format -> 'totals';
    if jsonb_typeof(v_totals) is distinct from 'array' or jsonb_array_length(v_totals) <> 5 then
      perform app_private.fail('BAD_PRICE', v_name || ': hamma narxni yozing');
    end if;
    -- 2 ... 6 pieces and then the price of one from the 7th on
    v_all := v_totals || jsonb_build_array(p -> v_format -> 'above');
    v_before := v_one;
    for i in 0..5 loop
      if jsonb_typeof(v_all -> i) is distinct from 'number' then
        perform app_private.fail('BAD_PRICE', v_name || ': hamma narxni yozing');
      end if;
      v_sum := (v_all ->> i)::numeric;
      if v_sum <= 0 or v_sum > 10000000000 or v_sum <> trunc(v_sum) then
        perform app_private.fail('BAD_PRICE', v_name || ': narx musbat butun son bo‘lsin');
      end if;
      -- What was checked is kept, not what was sent: 700000.0 would stop every order later.
      v_all := jsonb_set(v_all, array[i::text], to_jsonb(v_sum::bigint));
      -- More pieces never cost less: a zero left out is seen at once.
      if i = 5 then
        v_sum := v_sum * 7;
      end if;
      if v_sum < v_before then
        perform app_private.fail('BAD_PRICE', format('%s: %s dona %s donadan arzon chiqyapti', v_name, i + 2, i + 1));
      end if;
      v_before := v_sum;
    end loop;
    v_new := v_new || jsonb_build_object(v_format, jsonb_build_object('totals', v_all - 5, 'above', v_all -> 5));
  end loop;
  insert into public.settings (key, value) values ('prices', v_new)
  on conflict (key) do update set value = excluded.value, updated_at = now();
end
$$;
revoke execute on function public.admin_set_prices(jsonb) from public, anon;
grant execute on function public.admin_set_prices(jsonb) to authenticated;

/* ---- 2. the order keeps its table ---- */
-- Null: an order from before the three tables.
alter table public.orders
  add column price_format text check (price_format in ('standard', 'lead', 'baza')),
  add column table_total bigint check (table_total > 0);

/** Which table the order was written by and what the table said then. The pieces of all products count together. */
create or replace function app_private.keep_order_price(p_order uuid, p_format text, p_pipeline text) returns void
language plpgsql set search_path = '' as $$
declare
  v_format text := coalesce(nullif(p_format, ''), case when p_pipeline = 'baza' then 'baza' else 'lead' end);
  v_qty bigint;
  v_one bigint;
begin
  if v_format not in ('standard', 'lead', 'baza') then
    perform app_private.fail('BAD_PRICE_FORMAT', 'Narx turini tanlang');
  end if;
  select sum(i.qty), max(p.price) into v_qty, v_one
  from public.order_items i join public.products p on p.id = i.product_id where i.order_id = p_order;
  update public.orders set price_format = v_format,
    table_total = nullif(case when v_qty = 1 then v_one else app_private.table_price(v_format, v_qty) end, 0)
  where id = p_order;
end
$$;
revoke execute on function app_private.table_price(text, bigint), app_private.keep_order_price(uuid, text, text)
  from public, anon, authenticated;

-- Same as in 20261227000100_order_path.sql; the only new line is keep_order_price.
create or replace function public.change_stage(p_lead uuid, p_stage public.lead_stage, p jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  u public.users := app_private.require_user();
  l public.leads;
  v_note text := nullif(trim(coalesce(p ->> 'note', '')), '');
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_reason public.lost_reason;
  v_attempts int;
  v_task_kind public.task_kind;
  v_order uuid;
  v_own boolean := u.role in ('rop', 'admin');
  v_total bigint;
  v_address text := nullif(trim(coalesce(p #>> '{order,address}', '')), '');
  v_max int := coalesce((app_private.setting('max_attempts') #>> '{}')::int, 5);
begin
  if p_stage = 'confirmed' then
    -- Intake takes the customer lock first. Use the same lock order for
    -- orders, which may also write the customer address.
    perform 1 from public.customers where id = (
      select customer_id from public.leads where id = p_lead and public.can_see_lead(p_lead)
    ) for update;
  end if;
  l := app_private.lead_for_change(p_lead);
  v_attempts := l.attempts;
  if p ? 'expected_version' and (p ->> 'expected_version')::int is distinct from l.stage_version then
    perform app_private.fail('STALE_STAGE', 'Kartadagi etap o‘zgargan. Joriy holatni ko‘rib, qayta urinib ko‘ring.');
  end if;

  -- Allowed moves
  if p_stage = 'new' then
    perform app_private.fail('BAD_STAGE', 'Lidni "Yangi" etapga qaytarib bo‘lmaydi');
  end if;
  if l.stage = 'confirmed' then
    if p_stage = 'confirmed' then
      perform app_private.fail('BAD_STAGE', 'Buyurtma allaqachon tasdiqlangan');
    end if;
    if u.role <> 'admin' then
      perform app_private.fail('FORBIDDEN', 'Tasdiqlangan buyurtmani faqat admin qaytara oladi');
    end if;
    -- The parcel is on its way or paid for: its result is settled first (docs/loyiha.md B1.4).
    if exists (select 1 from public.orders where lead_id = p_lead and status = 'confirmed'
               and delivery_state in ('with_courier', 'delivered')) then
      perform app_private.fail('ORDER_ON_WAY', 'Zakaz kuryerda yoki topshirilgan. Avval natijasini o‘zgartiring');
    end if;
  end if;
  if p_stage = l.stage and p_stage in ('refused', 'invalid') then
    perform app_private.fail('BAD_STAGE', 'Lid allaqachon shu etapda');
  end if;
  if not app_private.is_open(l.stage) and app_private.is_open(p_stage)
     and exists (select 1 from public.leads where customer_id = l.customer_id and pipeline = l.pipeline and id <> l.id and app_private.is_open(stage)) then
    perform app_private.fail('DUPLICATE', 'Bu mijozning boshqa ochiq lidi bor');
  end if;

  -- What each stage needs
  case p_stage
    when 'no_answer' then
      v_attempts := l.attempts + 1;
      v_due := coalesce(v_due, public.next_retry_at(v_attempts));
      v_task_kind := 'retry';
    when 'consulting', 'callback', 'almost' then
      if v_due is null then
        perform app_private.fail('DUE_REQUIRED', case when p_stage = 'almost' then 'Mijoz qachon olishini (sana) tanlang' else 'Qayta qo‘ng‘iroq vaqtini tanlang' end);
      end if;
      v_task_kind := 'callback';
    when 'refused' then
      v_reason := nullif(p ->> 'reason', '')::public.lost_reason;
      if v_reason is null or v_reason not in ('expensive', 'distrust', 'not_needed', 'bought_elsewhere', 'other') then
        perform app_private.fail('REASON_REQUIRED', 'Rad etish sababini tanlang');
      end if;
      if v_reason = 'other' and v_note is null then
        perform app_private.fail('NOTE_REQUIRED', '"Boshqa" sabab uchun izoh yozing');
      end if;
    when 'invalid' then
      v_reason := coalesce(nullif(p ->> 'reason', '')::public.lost_reason, 'wrong_number');
      if v_reason not in ('wrong_number', 'duplicate') then
        perform app_private.fail('REASON_REQUIRED', 'Sababni tanlang: noto‘g‘ri raqam yoki dubl');
      end if;
    when 'confirmed' then
      v_total := app_private.order_total(p -> 'order');
    else
      null;
  end case;

  if v_due is not null and v_due < now() - interval '1 minute' then
    perform app_private.fail('DUE_PAST', 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
  end if;

  -- Close the lead's open call tasks (the result was recorded); other tasks stay unless the lead closes.
  update public.tasks set done_at = now(), done_by = u.id
  where lead_id = p_lead and done_at is null and canceled_at is null and kind <> 'other';
  if not app_private.is_open(p_stage) then
    update public.tasks set canceled_at = now()
    where lead_id = p_lead and done_at is null and canceled_at is null;
  end if;

  -- Leaving "confirmed" (admin): the order is canceled.
  if l.stage = 'confirmed' then
    update public.orders set status = 'canceled', canceled_at = now() where lead_id = p_lead and status = 'confirmed';
  end if;

  if p_stage = 'confirmed' then
    insert into public.orders (lead_id, total, address, delivery_date, note, created_by, approval, approved_at, approved_by, counted_at)
    values (p_lead, v_total, v_address,
      nullif(p #>> '{order,delivery_date}', '')::date, nullif(trim(coalesce(p #>> '{order,note}', '')), ''), u.id,
      -- An operator's order waits for the ROP; what the ROP or the admin writes is confirmed by them at once.
      case when v_own then 'ok' else 'waiting' end, case when v_own then now() end, case when v_own then u.id end,
      case when v_own then now() end)
    returning id into v_order;
    perform app_private.write_order_items(v_order, p #> '{order,items}');
    perform app_private.keep_order_price(v_order, p #>> '{order,price_format}', l.pipeline);
    perform app_private.keep_order_address(l.customer_id, v_address);
  end if;

  if v_task_kind is not null then
    insert into public.tasks (lead_id, kind, due_at, assignee_id, created_by)
    values (p_lead, v_task_kind, v_due, coalesce(l.owner_id, case when u.role = 'operator' then u.id end), u.id);
  end if;

  update public.leads set
    stage = p_stage,
    stage_version = stage_version + 1,
    attempts = v_attempts,
    stage_changed_at = now(),
    updated_at = now(),
    owner_id = coalesce(owner_id, case when u.role = 'operator' then u.id end),
    first_call_at = case when v_reason = 'duplicate' then first_call_at else coalesce(first_call_at, now()) end,
    contacted_at = case when p_stage in ('consulting', 'callback', 'almost', 'confirmed', 'refused') then coalesce(contacted_at, now()) else contacted_at end,
    confirmed_at = case when p_stage = 'confirmed' then now() end,
    closed_at = case when app_private.is_open(p_stage) then null else now() end,
    lost_reason = v_reason,
    lost_note = case when p_stage in ('refused', 'invalid') then v_note end
  where id = p_lead;

  perform app_private.event(p_lead, u.id, case when p_stage = 'confirmed' then 'order' else 'stage' end::public.event_kind,
    l.stage, p_stage, v_note,
    jsonb_strip_nulls(jsonb_build_object('due_at', v_due, 'reason', v_reason, 'attempt', case when p_stage = 'no_answer' then v_attempts end,
      'total', v_total, 'order_id', v_order)));

  return jsonb_build_object('id', p_lead, 'stage', p_stage, 'attempts', v_attempts, 'due_at', v_due,
    'suggest_close', p_stage = 'no_answer' and v_attempts >= v_max);
end
$function$;

-- Same here: the new lines are the ones with keep_order_price, after the update.
create or replace function public.update_order(p_order uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid;
  l public.leads;
  o public.orders;
  v_total bigint;
  v_address text := nullif(trim(coalesce(p ->> 'address', '')), '');
  v_before jsonb;
  v_after jsonb;
  v_changed boolean;
  v_approval text;
begin
  select lead_id into v_lead from public.orders where id = p_order;
  if v_lead is null or not public.can_see_lead(v_lead) then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  -- Lock order: customer, lead, order (same as change_stage).
  perform 1 from public.customers where id = (select customer_id from public.leads where id = v_lead) for update;
  l := app_private.lead_for_change(v_lead);
  select * into o from public.orders where id = p_order and status = 'confirmed' for update;
  if not found or l.stage <> 'confirmed' then
    perform app_private.fail('NOT_FOUND', 'Zakaz topilmadi');
  end if;
  if (p ->> 'expected_version')::int is distinct from o.delivery_version then
    perform app_private.fail('STALE_DELIVERY', 'Zakaz boshqa oynada o‘zgargan. Kartani yangilang.');
  end if;
  if not coalesce(o.delivery_state = 'returned', o.approval in ('waiting', 'rejected')) then
    perform app_private.fail('ORDER_LOCKED', 'ROP tasdiqlagan zakazni o‘zgartirib bo‘lmaydi. ROPga ayting: u qaytarsa, tuzatasiz');
  end if;

  v_total := app_private.order_total(p);
  select jsonb_object_agg(product_id, qty) into v_before from public.order_items where order_id = o.id;
  delete from public.order_items where order_id = o.id;
  perform app_private.write_order_items(o.id, p -> 'items');
  select jsonb_object_agg(product_id, qty) into v_after from public.order_items where order_id = o.id;
  perform app_private.keep_order_address(l.customer_id, v_address);

  v_changed := v_total is distinct from o.total or v_address is distinct from nullif(trim(coalesce(o.address, '')), '')
    or v_after is distinct from v_before;
  v_approval := case when o.approval = 'ok' and not v_changed then 'ok' else 'waiting' end;
  update public.orders set total = v_total, address = v_address,
    delivery_date = nullif(p ->> 'delivery_date', '')::date,
    note = nullif(trim(coalesce(p ->> 'note', '')), ''),
    approval = v_approval,
    approved_at = case when v_approval = 'ok' then approved_at end,
    approved_by = case when v_approval = 'ok' then approved_by end,
    approval_reason = null, approval_note = null,
    -- After an Atkaz it is a parcel to send again.
    delivery_state = null, courier_id = null, handed_at = null, returned_at = null, return_reason = null,
    delivery_version = delivery_version + 1
  where id = o.id;
  -- The table's sum is worked out again only for other goods or another table, and never past the ROP's answer.
  if v_approval = 'waiting' and (v_after is distinct from v_before
      or coalesce(nullif(p ->> 'price_format', ''), o.price_format) is distinct from o.price_format or o.price_format is null) then
    perform app_private.keep_order_price(o.id, coalesce(nullif(p ->> 'price_format', ''), o.price_format), l.pipeline);
  end if;

  -- What this order was given back for is done.
  update public.tasks set done_at = now(), done_by = u.id
  where lead_id = l.id and kind = 'other' and done_at is null and canceled_at is null
    and (title like 'ROP zakazni qaytardi:%' or title like 'Qayta aloqa: buyurtma qaytdi%');
  update public.leads set updated_at = now() where id = l.id;
  perform app_private.event(l.id, u.id, 'delivery', null, null, null, jsonb_strip_nulls(jsonb_build_object(
    'delivery', case when v_approval = 'ok' then 'resent' else 'sent' end, 'order_id', o.id, 'from', o.delivery_state,
    'total', v_total, 'total_before', case when v_total <> o.total then o.total end)));
  return jsonb_build_object('approval', v_approval, 'version', o.delivery_version + 1);
end
$$;

/* ---- 3. the ROP sees it ---- */
create or replace view public.v_order_desk with (security_invoker = true) as
select o.id as order_id, o.lead_id, l.room_id, r.name as room_name, s.full_name as operator_name,
  o.confirmed_at as placed_at, o.delivery_date, o.approval, o.delivery_state, o.delivery_version,
  case
    when o.delivery_state = 'with_courier' then 'way'
    when o.delivery_state in ('delivered', 'returned') then 'done'
    when o.delivery_state = 'canceled' then 'canceled'
    when o.approval = 'ok' then 'give'
    else o.approval
  end as step,
  c.full_name, c.phone_e164 as phone, c.region,
  coalesce(nullif(btrim(o.address), ''), concat_ws(', ', c.region, c.district, c.address)) as address, o.note, o.total,
  o.taken_total, o.courier_id, k.full_name as courier_name, o.return_reason,
  coalesce(o.delivered_at, o.returned_at) as finished_at,
  coalesce((select jsonb_agg(jsonb_build_object('product_id', p.id, 'name', p.name, 'qty', i.qty, 'taken', i.taken_qty)
      order by p.sort, p.name)
    from public.order_items i join public.products p on p.id = i.product_id where i.order_id = o.id), '[]'::jsonb) as items,
  o.price_format, o.table_total, l.pipeline
from public.orders o
join public.leads l on l.id = o.lead_id
join public.customers c on c.id = l.customer_id
left join public.rooms r on r.id = l.room_id
left join public.users s on s.id = o.created_by
left join public.couriers k on k.id = o.courier_id
where o.status = 'confirmed' and l.stage = 'confirmed';
