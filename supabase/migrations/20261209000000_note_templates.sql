-- V7-7 (docs/loyiha.md 16): an operator's own "Tayyor izoh" phrases. Only the author sees and deletes them;
-- the built-in list stays in the app. Adding goes through add_note_template (text check + 50 per user).

create table if not exists public.note_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  text text not null check (length(trim(text)) between 1 and 300),
  created_at timestamptz not null default now()
);

create index if not exists note_templates_user_idx on public.note_templates (user_id, created_at);

alter table public.note_templates enable row level security;

drop policy if exists note_templates_own_read on public.note_templates;
create policy note_templates_own_read on public.note_templates for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists note_templates_own_insert on public.note_templates;
create policy note_templates_own_insert on public.note_templates for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists note_templates_own_delete on public.note_templates;
create policy note_templates_own_delete on public.note_templates for delete to authenticated
  using (user_id = (select auth.uid()));

-- Reading and deleting are direct (RLS: own rows only); inserting only through the function below,
-- so the length check and the per-user limit cannot be skipped.
revoke all on public.note_templates from public, anon, authenticated;
grant select, delete on public.note_templates to authenticated;

create or replace function public.add_note_template(p_text text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_user();
  v_text text := trim(coalesce(p_text, ''));
  v uuid;
begin
  if length(v_text) < 1 or length(v_text) > 300 then
    perform app_private.fail('TEMPLATE_TEXT', 'Tayyor izoh 1–300 belgi bo‘lsin');
  end if;
  -- One writer per user at a time, so two tabs cannot pass the limit together.
  perform 1 from public.users where id = u.id for update;
  select id into v from public.note_templates where user_id = u.id and text = v_text;
  if found then
    return v;
  end if;
  if (select count(*) from public.note_templates where user_id = u.id) >= 50 then
    perform app_private.fail('TEMPLATE_LIMIT', 'Ko‘pi bilan 50 ta tayyor izoh. Keraksizini o‘chiring');
  end if;
  insert into public.note_templates (user_id, text) values (u.id, v_text) returning id into v;
  return v;
end
$$;

revoke execute on function public.add_note_template(text) from public, anon;
grant execute on function public.add_note_template(text) to authenticated;
