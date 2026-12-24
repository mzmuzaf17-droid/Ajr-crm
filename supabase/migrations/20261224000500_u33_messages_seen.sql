-- U33: one "Xabarlar" list (messages for me + new leads). A lead has no "read" mark of its own, so the user keeps
-- the moment they last pressed "Hammasi o'qildi"; leads that came to them later count as new.
alter table public.users add column messages_seen_at timestamptz;

create function public.mark_messages_read() returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  update public.note_mentions set read_at = now() where user_id = u.id and read_at is null;
  update public.users set messages_seen_at = now() where id = u.id;
end
$$;
revoke execute on function public.mark_messages_read() from public, anon;
grant execute on function public.mark_messages_read() to authenticated;
