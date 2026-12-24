-- U37 (docs/loyiha.md 15): the illnesses of a client, their symptoms and stage, marked on the illness pages.

-- {"bosim": {"symptoms": ["Bosh aylanishi"], "stage": "2-daraja"}}. Health data: never in the history or in exports.
alter table public.customer_profile add column illnesses jsonb not null default '{}'::jsonb;

-- What is marked for one illness. p: {symptoms: [text], stage: text | null, name?}; null removes the mark.
-- An empty "Muammosi" takes the name of the illness.
create function public.save_illness(p_lead uuid, p_illness text, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  l public.leads := app_private.lead_for_change(p_lead);
  v_symptoms jsonb := coalesce(nullif(p -> 'symptoms', 'null'::jsonb), '[]'::jsonb);
  v_stage text := nullif(btrim(coalesce(p ->> 'stage', '')), '');
  v_name text := left(nullif(btrim(coalesce(p ->> 'name', '')), ''), 100);
  v_all jsonb;
  v_problem text;
  v_new jsonb;
  v_fields jsonb := '["illnesses"]'::jsonb;
begin
  if p_illness is null or p_illness !~ '^[a-z]{2,20}$' then
    perform app_private.fail('BAD_ILLNESS', 'Kasallik topilmadi');
  end if;
  if p is not null and p <> 'null'::jsonb then
    if jsonb_typeof(p) <> 'object' or jsonb_typeof(v_symptoms) <> 'array' then
      perform app_private.fail('BAD_ILLNESS', 'Belgilar noto‘g‘ri yuborildi');
    end if;
    if jsonb_array_length(v_symptoms) > 20 or length(v_stage) > 80 or exists (
      select 1 from jsonb_array_elements(v_symptoms) s
      where jsonb_typeof(s) <> 'string' or length(s #>> '{}') not between 1 and 80
    ) then
      perform app_private.fail('BAD_ILLNESS', 'Belgilar noto‘g‘ri yuborildi');
    end if;
    v_new := jsonb_build_object('symptoms', v_symptoms, 'stage', v_stage);
  end if;

  insert into public.customer_profile (customer_id) values (l.customer_id) on conflict do nothing;
  select illnesses, problem into v_all, v_problem
    from public.customer_profile where customer_id = l.customer_id for update;
  -- Nothing new: no line in the history.
  if (v_all -> p_illness) is not distinct from v_new then
    return;
  end if;
  if v_new is not null and not v_all ? p_illness and (select count(*) from jsonb_object_keys(v_all)) >= 30 then
    perform app_private.fail('TOO_MANY', 'Kasalliklar juda ko‘p');
  end if;
  if v_new is not null and v_problem is null and v_name is not null then
    v_problem := v_name;
    v_fields := v_fields || '["problem"]'::jsonb;
  end if;
  update public.customer_profile set
    illnesses = case when v_new is null then illnesses - p_illness else illnesses || jsonb_build_object(p_illness, v_new) end,
    problem = v_problem, updated_at = now(), updated_by = u.id
  where customer_id = l.customer_id;
  perform app_private.event(l.id, u.id, 'edited', null, null, 'Mijoz anketasi yangilandi',
    jsonb_build_object('fields', v_fields));
end
$$;
revoke execute on function public.save_illness(uuid, text, jsonb) from public, anon;
grant execute on function public.save_illness(uuid, text, jsonb) to authenticated;
