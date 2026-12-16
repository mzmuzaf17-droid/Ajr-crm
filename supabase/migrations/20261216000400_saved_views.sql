-- Backend plan step 6: saved views — a named filter (URL query) of a list page, per user.

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  path text not null check (path ~ '^/[a-z/]{1,40}$'),
  name text not null check (length(name) between 1 and 40),
  query text not null check (length(query) <= 1000),
  created_at timestamptz not null default now(),
  unique (user_id, path, name)
);
alter table public.saved_views enable row level security;
revoke all on public.saved_views from public, anon;
grant select on public.saved_views to authenticated;
create policy saved_views_own on public.saved_views for select to authenticated using (user_id = auth.uid());

create or replace function public.save_view(p_path text, p_name text, p_query text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  n text := btrim(coalesce(p_name, ''));
  v uuid;
begin
  if n = '' or length(n) > 40 then
    perform app_private.fail('BAD_NAME', 'Nomini yozing (40 belgigacha)');
  end if;
  if coalesce(p_path, '') !~ '^/[a-z/]{1,40}$' or length(coalesce(p_query, '')) > 1000 then
    perform app_private.fail('BAD_VIEW', 'Ko‘rinishni saqlab bo‘lmadi');
  end if;
  insert into public.saved_views (user_id, path, name, query) values (u.id, p_path, n, coalesce(p_query, ''))
  on conflict (user_id, path, name) do update set query = excluded.query
  returning id into v;
  return v;
end $$;

create or replace function public.delete_view(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
begin
  delete from public.saved_views where id = p_id and user_id = u.id;
end $$;

revoke execute on function public.save_view(text, text, text), public.delete_view(uuid) from public, anon;
grant execute on function public.save_view(text, text, text), public.delete_view(uuid) to authenticated;
