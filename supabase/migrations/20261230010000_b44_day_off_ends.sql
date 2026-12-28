-- B4.4 (docs/loyiha.md 18.4): the last day off is over. A lead that waited for somebody goes to them as soon as anybody of
-- the room (or the admin) opens the CRM, not only when the next lead or order comes. No separate process is needed:
-- the pages call this together with "Xabarlar".

create function public.end_days_off() returns int
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_today date := (now() at time zone 'Asia/Tashkent')::date;
  v_room uuid;
  n int := 0;
begin
  for v_room in
    select r.id from public.rooms r
    where (u.role = 'admin' or r.id = u.room_id)
      and exists (select 1 from public.users x
        where x.room_id = r.id and x.role = 'operator' and x.is_active and x.off_until < v_today)
    order by r.id
    -- The room first, then its people, as hand_out() does. A busy room is left for the next page: nobody waits here.
    for no key update of r skip locked
  loop
    -- An empty day marks that this return is done, so the next pages only look.
    update public.users set off_until = null
    where room_id = v_room and role = 'operator' and is_active and off_until < v_today;
    n := n + app_private.hand_out(v_room);
  end loop;
  return n;
end
$$;
revoke execute on function public.end_days_off() from public, anon;
grant execute on function public.end_days_off() to authenticated;
