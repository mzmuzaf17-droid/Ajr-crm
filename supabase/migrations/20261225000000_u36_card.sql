-- U36 (docs/loyiha.md 15): the new customer card. The history keeps what a value was before, how a task ended
-- and which task was moved; a task can be given to the ROP; answers to the illness questions stay in the questionnaire.

-- Answers typed next to the illness questions: {"bosim:0": "150/95"}. Health data: never in the history or in exports.
alter table public.customer_profile add column answers jsonb not null default '{}'::jsonb;

-- As before; the history now has data.changes = {field: [before, after]} for the fields that really changed
-- (a new region also empties the district and the street).
create or replace function public.update_lead(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads;
  c public.customers;
  n public.customers;
  v_region text := nullif(btrim(coalesce(p ->> 'region', '')), '');
  v_district text := left(nullif(btrim(coalesce(p ->> 'district', '')), ''), 80);
  v_moved boolean;
  v_old jsonb;
  v_new jsonb;
  v_changes jsonb;
begin
  -- Keep the same customer -> lead lock order as intake and confirmation.
  select * into c from public.customers where id = (
    select customer_id from public.leads where id = p_lead and public.can_see_lead(p_lead)
  ) for update;
  l := app_private.lead_for_change(p_lead);
  if p ? 'full_name' and nullif(trim(coalesce(p ->> 'full_name', '')), '') is null then
    perform app_private.fail('NAME_REQUIRED', 'Mijoz ismini yozing');
  end if;
  v_region := case when p ? 'region' then v_region else c.region end;
  v_moved := c.region is not null and v_region is distinct from c.region;
  v_district := case when p ? 'district' then v_district when v_moved then null else c.district end;
  -- A street typed before districts existed stays when the district is chosen for the first time.
  v_moved := v_moved or (c.district is not null and v_district is distinct from c.district);
  update public.customers set
    full_name = case when p ? 'full_name' then trim(p ->> 'full_name') else full_name end,
    region = v_region,
    district = v_district,
    address = case when p ? 'address' then nullif(trim(coalesce(p ->> 'address', '')), '')
                   when v_moved and p ? 'district' or v_moved and p ? 'region' then null
                   else address end
  where id = l.customer_id
  returning * into n;
  if p ? 'product_id' then
    update public.leads set product_id = nullif(p ->> 'product_id', '')::uuid, updated_at = now() where id = l.id;
  end if;
  v_old := jsonb_build_object('full_name', c.full_name, 'region', c.region, 'district', c.district, 'address', c.address,
    'product', (select name from public.products where id = l.product_id));
  v_new := jsonb_build_object('full_name', n.full_name, 'region', n.region, 'district', n.district, 'address', n.address,
    'product', (select name from public.products
      where id = case when p ? 'product_id' then nullif(p ->> 'product_id', '')::uuid else l.product_id end));
  select coalesce(jsonb_object_agg(o.key, jsonb_build_array(o.value, v_new -> o.key)), '{}'::jsonb) into v_changes
    from jsonb_each(v_old) o where o.value is distinct from v_new -> o.key;
  perform app_private.event(l.id, u.id, 'edited', null, null, null, (p - 'note') || jsonb_build_object('changes', v_changes));
end
$$;

-- As before; the history now names the answers that changed (data.fields), never what they say.
create or replace function public.save_customer_profile(p_lead uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  f text;
  a public.customer_profile;
  b public.customer_profile;
  v_fields jsonb;
begin
  insert into public.customer_profile (customer_id) values (l.customer_id) on conflict do nothing;
  select * into a from public.customer_profile where customer_id = l.customer_id for update;
  foreach f in array array['for_whom', 'problem', 'since', 'previous_product', 'chronic', 'pregnancy', 'allergy'] loop
    if p ? f then
      execute format('update public.customer_profile set %I = $1 where customer_id = $2', f)
      using left(nullif(trim(coalesce(p ->> f, '')), ''), 300), l.customer_id;
    end if;
  end loop;
  if p ? 'age' then
    update public.customer_profile set age = nullif(p ->> 'age', '')::int where customer_id = l.customer_id;
  end if;
  if p ? 'gender' then
    update public.customer_profile set gender = nullif(p ->> 'gender', '') where customer_id = l.customer_id;
  end if;
  update public.customer_profile set updated_at = now(), updated_by = u.id where customer_id = l.customer_id
  returning * into b;
  select coalesce(jsonb_agg(o.key order by o.key), '[]'::jsonb) into v_fields
    from jsonb_each(to_jsonb(a) - 'updated_at' - 'updated_by' - 'answers') o where o.value is distinct from to_jsonb(b) -> o.key;
  perform app_private.event(l.id, u.id, 'edited', null, null, 'Mijoz anketasi yangilandi',
    jsonb_build_object('fields', v_fields));
end
$$;

-- One answer to a question of the illness page; an empty one is removed.
create function public.save_script_answer(p_lead uuid, p_key text, p_answer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  v_answer text := left(nullif(trim(coalesce(p_answer, '')), ''), 300);
  v_all jsonb;
begin
  if p_key is null or p_key !~ '^[a-z]{2,20}:[0-9]$' then
    perform app_private.fail('BAD_QUESTION', 'Savol topilmadi');
  end if;
  insert into public.customer_profile (customer_id) values (l.customer_id) on conflict do nothing;
  select answers into v_all from public.customer_profile where customer_id = l.customer_id for update;
  -- Nothing new: no line in the history.
  if (v_all ->> p_key) is not distinct from v_answer then
    return;
  end if;
  if not v_all ? p_key and (select count(*) from jsonb_object_keys(v_all)) >= 100 then
    perform app_private.fail('TOO_MANY', 'Javoblar juda ko‘p');
  end if;
  update public.customer_profile set
    answers = case when v_answer is null then answers - p_key else answers || jsonb_build_object(p_key, v_answer) end,
    updated_at = now(), updated_by = u.id
  where customer_id = l.customer_id;
  perform app_private.event(l.id, u.id, 'edited', null, null, 'Mijoz anketasi yangilandi',
    jsonb_build_object('fields', jsonb_build_array('answers')));
end
$$;
revoke execute on function public.save_script_answer(uuid, text, text) from public, anon;
grant execute on function public.save_script_answer(uuid, text, text) to authenticated;

-- As before; the history also says which task was moved.
create or replace function public.reschedule_task(p_task uuid, p_due timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  t public.tasks := app_private.task_for_change(p_task);
begin
  if p_due is null or p_due < now() - interval '1 minute' then
    perform app_private.fail('DUE_PAST', 'Vaqt o‘tib ketgan. Kelajakdagi vaqtni tanlang');
  end if;
  update public.tasks set due_at = p_due where id = t.id;
  if t.lead_id is not null then
    perform app_private.event(t.lead_id, u.id, 'task_created', null, null, 'Vazifa vaqti o‘zgardi',
      jsonb_build_object('due_at', p_due, 'from', t.due_at, 'title', coalesce(t.title, t.kind::text)));
  end if;
end
$$;

-- As before, plus result ("talked" | "no_answer") and the next call, kept in the history.
-- p: {note?, next_due_at?, result?, stage?, data?}. data is the payload of change_stage.
-- An open lead always keeps an open task: closing the last one asks for the next call (or a new stage).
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
-- As before, plus assignee_id: myself, the operator of the client, or the ROP of the client's room.
create or replace function public.create_task(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_lead uuid := nullif(p ->> 'lead_id', '')::uuid;
  v_due timestamptz := nullif(p ->> 'due_at', '')::timestamptz;
  v_title text := nullif(trim(coalesce(p ->> 'title', '')), '');
  v_who uuid := nullif(p ->> 'assignee_id', '')::uuid;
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
  if v_who is not null and v_who <> u.id and not exists (
    select 1 from public.leads l join public.users s on s.id = v_who and s.is_active
    where l.id = v_lead and (s.id = l.owner_id or (s.role = 'rop' and s.room_id = l.room_id))
  ) then
    perform app_private.fail('BAD_ASSIGNEE', 'Vazifani bu xodimga berib bo‘lmaydi');
  end if;
  insert into public.tasks (lead_id, kind, title, due_at, assignee_id, created_by)
  values (v_lead, 'other', left(v_title, 200), v_due,
    coalesce(v_who, case when u.role = 'operator' then u.id else (select owner_id from public.leads where id = v_lead) end), u.id)
  returning id into v;
  if v_lead is not null then
    perform app_private.event(v_lead, u.id, 'task_created', null, null, v_title, jsonb_strip_nulls(jsonb_build_object('due_at', v_due,
      'to', case when v_who <> u.id then v_who end)));
  end if;
  return v;
end
$$;

