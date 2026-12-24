-- U31 (docs/loyiha.md, "UX tuzatish 8"): on the new card every ready note ("Tezkor izoh") stands in one list that its
-- owner edits in "Sozlash". The eight standard ones lived in the app and could not be removed; now each person has
-- them as their own rows: people who are already here get them once, a new person gets them when they are added.

create function app_private.give_quick_notes(p_user uuid, p_from timestamptz) returns void
language sql security definer set search_path = '' as $$
  insert into public.note_templates (user_id, text, created_at)
  select p_user, t.text, p_from + t.n * interval '1 millisecond'
  from unnest(array[
    'Qimmat dedi',
    'Oilasi bilan maslahatlashadi',
    'Shifokor bilan maslahatlashadi',
    'Ertaga qo‘ng‘iroq qilishni so‘radi',
    'Kechqurun qo‘ng‘iroq qilish kerak',
    'Narxini so‘radi, o‘ylab ko‘radi',
    'Telefoni o‘chiq',
    'Pul tushgach oladi'
  ]) with ordinality as t (text, n)
  where not exists (select 1 from public.note_templates x where x.user_id = p_user and x.text = t.text)
$$;

create function app_private.new_user_quick_notes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.give_quick_notes(new.id, now());
  return new;
end
$$;

revoke execute on function app_private.give_quick_notes(uuid, timestamptz) from public, anon, authenticated;
revoke execute on function app_private.new_user_quick_notes() from public, anon, authenticated;

create trigger users_quick_notes after insert on public.users
  for each row execute function app_private.new_user_quick_notes();

-- Before a person's own ones, in the order they had on the old card.
select app_private.give_quick_notes(
  u.id,
  coalesce((select min(x.created_at) from public.note_templates x where x.user_id = u.id), now()) - interval '1 minute'
)
from public.users u;
