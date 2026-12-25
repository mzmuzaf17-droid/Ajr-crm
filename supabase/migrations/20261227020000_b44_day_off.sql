-- B4.4 (docs/loyiha.md 18.4): new leads go to operators who are at work. The ROP marks who is off and until which day.

-- The last day off, that day included (Tashkent). It ends by itself; a day in the past means nothing.
alter table public.users add column off_until date;

-- The last day off if it is not over yet, else null.
create function app_private.off_until(p_day date) returns date
language sql stable set search_path = '' as $$
  select case when p_day >= (now() at time zone 'Asia/Tashkent')::date then p_day end
$$;
revoke execute on function app_private.off_until(date) from public, anon, authenticated;

-- As in 20261226040000_b45_spam_again.sql, plus v_work: only operators who are at work are in the turn.
create or replace function app_private.hand_out(p_room uuid, p_leads uuid[] default '{}') returns int
language plpgsql set search_path = '' as $$
declare
  r public.rooms;
  ids uuid[];
  names text[];
  loads int[];
  sinces timestamptz[];
  earned boolean[];
  n int := 0;
  v_lead uuid;
  k int;
  v_had uuid[];
  v_work uuid[];
begin
  select * into r from public.rooms where id = p_room for no key update;
  if r.lead_mode is null or r.lead_mode = 'manual' then
    return 0;
  end if;
  -- An operator who is being closed or moved to another room right now gets nothing: wait for that, then look.
  perform 1 from public.users where room_id = p_room and role = 'operator' for share;
  -- At work today. When the whole room is off, everybody: a client is not left without anybody.
  select coalesce(array_agg(u.id) filter (where app_private.off_until(u.off_until) is null), array_agg(u.id)) into v_work
    from public.users u where u.room_id = p_room and u.role = 'operator' and u.is_active;
  -- In turn order: with equal loads the first of the list is next.
  select array_agg(t.user_id order by t.turn), array_agg(t.name order by t.turn), array_agg(t.since order by t.turn),
    array_agg(case when r.lead_mode = 'auto' then t.today else t.given end order by t.turn),
    array_agg(r.lead_mode = 'quota' and t.given >= r.quota_leads order by t.turn)
    into ids, names, sinces, loads, earned
    from app_private.lead_turns(p_room) t where t.ready and t.user_id = any(v_work);
  if ids is null then
    return 0;
  end if;

  for v_lead in
    select l.id from public.leads l
    where l.room_id = p_room and l.owner_id is null and l.pipeline = 'lidlar' and app_private.is_open(l.stage)
      and (l.received_at >= r.lead_mode_at or l.id = any(p_leads))
    order by l.created_at, l.id
    for no key update skip locked
  loop
    -- Spam before: for somebody new. It waits for one to have a turn, unless everybody at work has had this client.
    v_had := app_private.spam_operators(v_lead);
    if v_had @> v_work then
      v_had := '{}';
    end if;
    select i into k from generate_subscripts(ids, 1) i
    where (r.lead_mode = 'auto' or earned[i] or loads[i] < r.quota_leads) and ids[i] <> all(v_had)
    order by case when earned[i] then 0 else loads[i] end, i limit 1;
    continue when k is null and v_had <> '{}';
    exit when k is null;

    if earned[k] or sinces[k] > now() then
      -- The next N leads begin (or a transaction that started earlier got its turn later: keep its lead in the count).
      insert into app_private.lead_portions (user_id, started_at) values (ids[k], now())
      on conflict (user_id) do update set started_at = excluded.started_at;
      loads[k] := case when earned[k] then 0 else loads[k] end;
      sinces[k] := now();
      earned[k] := false;
    end if;
    loads[k] := loads[k] + 1;

    perform app_private.event(v_lead, null, 'assigned', null, null, names[k], jsonb_build_object('to', ids[k], 'reason',
      case when r.lead_mode = 'auto' then 'Avtomatik taqsimlandi' else 'Samaradorlik bo‘yicha taqsimlandi' end));
    update public.leads set owner_id = ids[k], updated_at = now() where id = v_lead;
    update public.tasks set assignee_id = ids[k] where lead_id = v_lead and done_at is null and canceled_at is null;
    n := n + 1;
  end loop;
  return n;
end
$$;

-- As before, plus off_until of each operator.
create or replace function public.lead_distribution(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  u public.users := app_private.require_rop_of(p_room);
  v jsonb;
begin
  select jsonb_build_object(
    'mode', coalesce(r.lead_mode, case when app_private.single_operator(r.id) is null then 'manual' else 'auto' end),
    'chosen', r.lead_mode is not null, 'leads', r.quota_leads, 'sum', r.quota_sum,
    'waiting', (select count(*) from public.leads l
      where l.room_id = r.id and l.owner_id is null and l.pipeline = 'lidlar' and app_private.is_open(l.stage)),
    'operators', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.user_id, 'name', t.name, 'today', t.today, 'given', t.given,
        'sold', t.sold, 'ready', t.ready, 'turn', t.turn, 'off_until', app_private.off_until(w.off_until))
        order by t.name, t.user_id)
      from app_private.lead_turns(r.id) t join public.users w on w.id = t.user_id), '[]'::jsonb)
  ) into v from public.rooms r where r.id = p_room;
  return v;
end
$$;

-- The ROP of the operator's room or the admin. p_until: the last day off; null — back at work.
-- Returns how many waiting leads were given at once (somebody came back).
create function public.set_operator_off(p_user uuid, p_until date) returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users;
  v_room uuid := (select room_id from public.users where id = p_user and role = 'operator' and is_active);
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
begin
  u := app_private.require_rop_of(v_room);
  if v_room is null then
    perform app_private.fail('NOT_FOUND', 'Operator topilmadi');
  end if;
  if p_until not between v_today and v_today + 60 then
    perform app_private.fail('BAD_DATE', 'Sana bugundan 60 kungacha bo‘lsin');
  end if;
  -- The room first, then its people, as hand_out() does: two of them at once do not deadlock.
  perform 1 from public.rooms where id = v_room for no key update;
  update public.users set off_until = p_until
  where id = p_user and room_id = v_room and role = 'operator' and is_active;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Operator topilmadi');
  end if;
  return app_private.hand_out(v_room);
end
$$;
revoke execute on function public.set_operator_off(uuid, date) from public, anon;
grant execute on function public.set_operator_off(uuid, date) to authenticated;
