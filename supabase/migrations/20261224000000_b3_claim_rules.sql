-- B3.2 (docs/loyiha.md 17): forbidden promises ("davolaydi", "100% kafolat", "dori").
-- Only the list lives here: the admin edits it, every worker reads it. The screen compares notes with it and warns;
-- nothing is blocked and nothing is written about the worker.

create table public.claim_rules (
  id uuid primary key default gen_random_uuid(),
  phrase text not null check (length(phrase) between 2 and 60 and phrase ~ '[[:alnum:]]'),
  hint text check (length(hint) <= 200),
  exceptions text check (length(exceptions) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);
create unique index claim_rules_phrase_idx on public.claim_rules (lower(phrase));
alter table public.claim_rules enable row level security;
create policy claim_rules_read on public.claim_rules for select to authenticated
  using ((select public.current_app_role()) is not null);
revoke all on public.claim_rules from public, anon, authenticated;
grant select on public.claim_rules to authenticated;

insert into public.claim_rules (phrase, hint, exceptions) values
  ('davola', 'BAD kasallikni davolamaydi. Bunday va’da bermang', 'davolan, davolamay'),
  ('100% kafolat', 'Natijaga kafolat berilmaydi', null),
  ('dori', 'BAD dori emas, biologik faol qo‘shimcha',
    'dori emas, dorivor, dorixona, dori ichadi, dori ichyapti, dori ichgan, dorilar ichadi');

-- p: {id?, phrase, hint, exceptions (comma separated)}. Returns the id.
create function public.admin_save_claim_rule(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_phrase text := btrim(regexp_replace(coalesce(p ->> 'phrase', ''), '[[:space:]]+', ' ', 'g'));
  v_hint text := nullif(btrim(coalesce(p ->> 'hint', '')), '');
  v_exceptions text := nullif(btrim(coalesce(p ->> 'exceptions', '')), '');
begin
  if length(v_phrase) not between 2 and 60 or v_phrase !~ '[[:alnum:]]' then
    perform app_private.fail('CLAIM_TEXT', 'So‘z yoki ibora 2–60 belgi bo‘lsin');
  end if;
  if length(v_hint) > 200 or length(v_exceptions) > 300 then
    perform app_private.fail('CLAIM_LONG', 'Maslahat 200, istisnolar 300 belgidan oshmasin');
  end if;
  -- One writer at a time: the duplicate check and the limit cannot be passed by two tabs together.
  perform pg_advisory_xact_lock(hashtext('claim_rules'));
  if exists (select 1 from public.claim_rules r where lower(r.phrase) = lower(v_phrase) and r.id is distinct from v_id) then
    perform app_private.fail('CLAIM_DUPLICATE', 'Bu so‘z ro‘yxatda bor');
  end if;
  if v_id is null then
    if (select count(*) from public.claim_rules) >= 100 then
      perform app_private.fail('CLAIM_LIMIT', 'Ko‘pi bilan 100 ta so‘z. Keraksizini o‘chiring');
    end if;
    insert into public.claim_rules (phrase, hint, exceptions, updated_by)
    values (v_phrase, v_hint, v_exceptions, u.id) returning id into v_id;
    return v_id;
  end if;
  update public.claim_rules set phrase = v_phrase, hint = v_hint, exceptions = v_exceptions,
    updated_at = now(), updated_by = u.id
  where id = v_id;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bu so‘z o‘chirilgan. Sahifani yangilang');
  end if;
  return v_id;
end
$$;
revoke execute on function public.admin_save_claim_rule(jsonb) from public, anon;
grant execute on function public.admin_save_claim_rule(jsonb) to authenticated;

create function public.admin_delete_claim_rule(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  delete from public.claim_rules where id = p_id;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bu so‘z allaqachon o‘chirilgan');
  end if;
end
$$;
revoke execute on function public.admin_delete_claim_rule(uuid) from public, anon;
grant execute on function public.admin_delete_claim_rule(uuid) to authenticated;
