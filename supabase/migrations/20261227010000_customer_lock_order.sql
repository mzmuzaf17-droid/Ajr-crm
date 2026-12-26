-- Lock order: customer, lead, task (docs/loyiha.md 7). Saving the questionnaire, an illness, an answer or a contact took
-- the lead first and the customer only afterwards (the new row needs a key share of the customer). ingest(), change_stage()
-- and update_lead() take the customer first, so an operator who saved an answer while the same client applied again got
-- "deadlock detected", or the application did.

-- As before; the customer comes first. Every function that changes a card begins here, so none of them can turn the order
-- around. "no key": a row that only refers to the customer does not have to wait.
create or replace function app_private.lead_for_change(p_lead uuid) returns public.leads
language plpgsql set search_path = '' as $$
declare
  l public.leads;
begin
  perform 1 from public.customers where id = (select customer_id from public.leads where id = p_lead) for no key update;
  select * into l from public.leads where id = p_lead for update;
  if not found or not public.can_see_lead(p_lead) then
    perform app_private.fail('NOT_FOUND', 'Lid topilmadi');
  end if;
  return l;
end
$$;

-- As in 20261224000000_u31_contacts_address.sql, plus the lock of the customer before the call is written.
CREATE OR REPLACE FUNCTION public.log_call(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_call text := nullif(trim(coalesce(p ->> 'call_id', '')), '');
  v_phone text := app_private.normalize_phone(p ->> 'phone');
  v_dir text := case when p ->> 'direction' = 'in' then 'in' else 'out' end;
  v_status text := coalesce(nullif(p ->> 'status', ''), 'answered');
  v_dur int := greatest(coalesce(nullif(p ->> 'duration', '')::numeric, 0), 0)::int;
  v_rec text := nullif(trim(coalesce(p ->> 'recording_url', '')), '');
  v_at timestamptz := coalesce(nullif(p ->> 'started_at', '')::timestamptz, now());
  op public.users;
  l public.leads;
  v_customers uuid[];
  v_contact text;
  v_matches int;
  v_auto boolean := false;
  v_claims text := current_setting('request.jwt.claims', true);
begin
  if v_call is null then
    perform app_private.fail('BAD_INPUT', 'call_id kerak');
  end if;
  if v_status not in ('answered', 'no_answer', 'busy', 'failed') then
    perform app_private.fail('BAD_INPUT', 'status: answered, no_answer, busy yoki failed');
  end if;
  if v_rec is not null and (v_rec !~ '^https?://' or length(v_rec) > 1000) then
    v_rec := null;
  end if;
  if exists (select 1 from public.calls where call_id = v_call) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;

  select * into op from public.users where sip_ext = nullif(p ->> 'ext', '') and is_active;
  if v_phone is not null then
    -- The client's own number first; else an extra contact (husband, son …) of one client.
    select array_agg(id) into v_customers from public.customers where phone_e164 = v_phone;
    if v_customers is null then
      select array_agg(customer_id), min(name) into v_customers, v_contact from public.customer_contacts where phone_e164 = v_phone;
    end if;
    -- If the two open boards both match this extension, the PBX payload
    -- cannot identify the card. Keep the call log but don't change either board.
    select count(*) into v_matches
    from public.leads l2 join public.customers c on c.id = l2.customer_id
    where c.id = any(v_customers) and app_private.is_open(l2.stage)
      and ((l2.owner_id is not distinct from op.id) or not exists (
        select 1 from public.leads own
        where own.customer_id = c.id and app_private.is_open(own.stage) and own.owner_id = op.id
      ));
    if v_matches <= 1 then
      select l2.* into l from public.leads l2 join public.customers c on c.id = l2.customer_id
      where c.id = any(v_customers)
      order by app_private.is_open(l2.stage) desc, (l2.owner_id is not distinct from op.id) desc, l2.created_at desc
      limit 1;
    end if;
  end if;

  -- The customer first: the call and its history hold the lead, and change_stage() below needs the customer. What the
  -- operator saved while we waited counts too, so the attempt is not marked twice.
  if l.id is not null then
    perform 1 from public.customers where id = l.customer_id for no key update;
    select * into l from public.leads where id = l.id;
  end if;

  insert into public.calls (call_id, lead_id, user_id, phone_e164, direction, status, duration_sec, recording_url, started_at)
  values (v_call, l.id, op.id, v_phone, v_dir, v_status, v_dur, v_rec, v_at);

  if l.id is not null then
    perform app_private.event(l.id, op.id, 'call', null, null, null,
      jsonb_strip_nulls(jsonb_build_object('direction', v_dir, 'status', v_status, 'duration', v_dur, 'recording_url', v_rec,
        'call_id', v_call, 'contact', v_contact)));

    -- Unanswered outgoing call → "Ko'tarmadi" (as the operator who called), unless they already marked it.
    if v_contact is null and v_dir = 'out' and v_status in ('no_answer', 'busy') and op.id is not null and l.owner_id = op.id
       and l.stage in ('new', 'no_answer')
       and not exists (select 1 from public.lead_events where lead_id = l.id and kind = 'stage' and to_stage = 'no_answer'
                       and created_at > now() - interval '3 minutes') then
      begin
        perform set_config('request.jwt.claims', jsonb_build_object('sub', op.id)::text, true);
        perform public.change_stage(l.id, 'no_answer', jsonb_build_object('note', 'Avtomatik: telefoniya'));
        v_auto := true;
      exception when others then
        v_auto := false;
      end;
      perform set_config('request.jwt.claims', coalesce(v_claims, ''), true);
    end if;
  end if;
  return jsonb_build_object('ok', true, 'lead_id', l.id, 'auto_no_answer', v_auto);
end $function$;
