-- Backend plan step 12: Telegram morning digest (after 09:00 Tashkent, once a day per user with a chat id).
-- Operator: own tasks due today and overdue. ROP: yesterday in the room; admin: yesterday overall.
-- Numbers only: no customer name or phone ever goes to Telegram.
-- shortcut: digest only, no bot commands (/vazifalar); add getUpdates polling when people ask for it.

alter table public.users add column digest_sent_on date;

create or replace function app_private.enqueue_digests(p_now timestamptz default now()) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_local timestamp := p_now at time zone 'Asia/Tashkent';
  v_today date := v_local::date;
  v_day_start timestamptz := v_today::timestamp at time zone 'Asia/Tashkent';
  v_yest_start timestamptz := (v_today - 1)::timestamp at time zone 'Asia/Tashkent';
  u public.users;
  v_n int := 0;
begin
  if extract(hour from v_local) < 9 then
    return 0;
  end if;
  for u in
    select * from public.users
    where is_active and telegram_chat_id is not null and role in ('operator', 'rop', 'admin')
      and (digest_sent_on is null or digest_sent_on < v_today)
    for update skip locked
  loop
    if u.role = 'operator' then
      perform app_private.outbox_add('telegram.digest', jsonb_build_object(
        'chat_id', u.telegram_chat_id, 'kind', 'operator',
        'tasks_today', (select count(*) from public.tasks t
          where t.assignee_id = u.id and t.done_at is null and t.canceled_at is null
            and t.due_at >= v_day_start and t.due_at < v_day_start + interval '1 day'),
        'tasks_overdue', (select count(*) from public.tasks t
          where t.assignee_id = u.id and t.done_at is null and t.canceled_at is null and t.due_at < v_day_start)));
    else
      perform app_private.outbox_add('telegram.digest', jsonb_build_object(
        'chat_id', u.telegram_chat_id, 'kind', u.role::text, 'date', v_today - 1,
        'leads', (select count(*) from public.leads l
          where l.created_at >= v_yest_start and l.created_at < v_day_start and l.pipeline = 'lidlar'
            and (u.role = 'admin' or l.room_id = u.room_id)),
        'orders', (select count(*) from public.orders o join public.leads l on l.id = o.lead_id
          where o.confirmed_at >= v_yest_start and o.confirmed_at < v_day_start and o.status <> 'canceled'
            and (u.role = 'admin' or l.room_id = u.room_id)),
        'orders_sum', (select coalesce(sum(o.total), 0) from public.orders o join public.leads l on l.id = o.lead_id
          where o.confirmed_at >= v_yest_start and o.confirmed_at < v_day_start and o.status <> 'canceled'
            and (u.role = 'admin' or l.room_id = u.room_id))));
    end if;
    update public.users set digest_sent_on = v_today where id = u.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

revoke execute on function app_private.enqueue_digests(timestamptz) from public;
