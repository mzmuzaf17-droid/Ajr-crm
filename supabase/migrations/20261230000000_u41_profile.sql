-- U41 (docs/loyiha.md): "Mening profilim" keeps my own phone and photo. Only additions.

alter table public.users
  add column phone text check (phone ~ '^\+998[0-9]{9}$'),
  -- when the photo was saved: the browser asks for a new one only after it changes
  add column photo_at timestamptz;

-- Apart from users: the lists of people never carry the pictures.
create table public.user_photos (
  user_id uuid primary key references public.users (id) on delete cascade,
  -- a small square JPEG, made in the browser
  body bytea not null check (octet_length(body) <= 204800 and substring(body from 1 for 3) = '\xffd8ff'::bytea)
);
alter table public.user_photos enable row level security;
revoke all on public.user_photos from public, anon, authenticated;
grant select on public.user_photos to authenticated;
-- Whoever may see the person (users_read) may see the photo.
create policy user_photos_read on public.user_photos for select to authenticated
  using (exists (select 1 from public.users u where u.id = user_photos.user_id));

create function public.set_my_phone(p_phone text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_staff();
begin
  if p_phone is not null and p_phone !~ '^\+998[0-9]{9}$' then
    perform app_private.fail('BAD_PHONE', 'Telefon raqamini to‘liq yozing');
  end if;
  update public.users set phone = p_phone where id = u.id;
end
$$;
revoke execute on function public.set_my_phone(text) from public, anon;
grant execute on function public.set_my_phone(text) to authenticated;

-- p_jpeg: base64; null takes the photo away.
create function public.set_my_photo(p_jpeg text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_staff();
  v_body bytea;
begin
  if p_jpeg is null then
    delete from public.user_photos where user_id = u.id;
    update public.users set photo_at = null where id = u.id;
    return;
  end if;
  begin
    v_body := decode(p_jpeg, 'base64');
  exception when others then
    v_body := null;
  end;
  if v_body is null or octet_length(v_body) > 204800 or substring(v_body from 1 for 3) <> '\xffd8ff'::bytea then
    perform app_private.fail('BAD_PHOTO', 'Rasm mos kelmadi. Boshqa rasm tanlang');
  end if;
  insert into public.user_photos (user_id, body) values (u.id, v_body)
    on conflict (user_id) do update set body = excluded.body;
  update public.users set photo_at = now() where id = u.id;
end
$$;
revoke execute on function public.set_my_photo(text) from public, anon;
grant execute on function public.set_my_photo(text) to authenticated;
