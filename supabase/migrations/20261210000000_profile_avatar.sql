-- Personal avatars only. This new table does not change the users schema or existing records.
create table public.profile_avatars (
  user_id uuid primary key references public.users(id) on delete cascade,
  image_base64 text not null check (length(image_base64) between 16 and 180000)
);

alter table public.profile_avatars enable row level security;
create policy profile_avatar_self on public.profile_avatars
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
revoke all on public.profile_avatars from public, anon;
grant select, insert, update, delete on public.profile_avatars to authenticated;
