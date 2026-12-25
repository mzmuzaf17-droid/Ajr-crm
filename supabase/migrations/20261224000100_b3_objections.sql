-- B3.3 (docs/loyiha.md 17): objections library. What the client says and what to answer, per product
-- (product_id null = every product). The admin writes it, every worker reads it on the lead card.

create table public.product_objections (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products (id) on delete cascade,
  question text not null check (length(btrim(question)) between 1 and 200),
  answer text not null check (length(btrim(answer)) between 1 and 1000),
  sort integer not null default 0 check (sort between 0 and 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id)
);
create index product_objections_product_idx on public.product_objections (product_id, sort);
alter table public.product_objections enable row level security;
create policy product_objections_read on public.product_objections for select to authenticated
  using ((select public.current_app_role()) is not null);
revoke all on public.product_objections from public, anon, authenticated;
grant select on public.product_objections to authenticated;

-- p: {id?, product_id ('' = every product), question, answer, sort}. Returns the id.
create function public.admin_save_objection(p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_product uuid := nullif(p ->> 'product_id', '')::uuid;
  v_question text := btrim(coalesce(p ->> 'question', ''));
  v_answer text := btrim(coalesce(p ->> 'answer', ''));
  v_sort int := coalesce(nullif(p ->> 'sort', '')::int, 0);
begin
  if v_question = '' or v_answer = '' then
    perform app_private.fail('OBJECTION_TEXT', 'E’tiroz va javobni yozing');
  end if;
  if length(v_question) > 200 or length(v_answer) > 1000 then
    perform app_private.fail('OBJECTION_LONG', 'E’tiroz 200, javob 1000 belgidan oshmasin');
  end if;
  if v_sort not between 0 and 1000 then
    perform app_private.fail('OBJECTION_SORT', 'Tartib raqami 0–1000 bo‘lsin');
  end if;
  if v_product is not null then
    perform 1 from public.products where id = v_product;
    if not found then
      perform app_private.fail('NOT_FOUND', 'Mahsulot topilmadi');
    end if;
  end if;
  -- One writer at a time, so two tabs cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtext('product_objections'));
  if (select count(*) from public.product_objections o
      where o.product_id is not distinct from v_product and o.id is distinct from v_id) >= 50 then
    perform app_private.fail('OBJECTION_LIMIT', 'Bitta mahsulotga ko‘pi bilan 50 ta e’tiroz. Keraksizini o‘chiring');
  end if;
  if v_id is null then
    insert into public.product_objections (product_id, question, answer, sort, updated_by)
    values (v_product, v_question, v_answer, v_sort, u.id) returning id into v_id;
    return v_id;
  end if;
  update public.product_objections set product_id = v_product, question = v_question, answer = v_answer,
    sort = v_sort, updated_at = now(), updated_by = u.id
  where id = v_id;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bu e’tiroz o‘chirilgan. Sahifani yangilang');
  end if;
  return v_id;
end
$$;
revoke execute on function public.admin_save_objection(jsonb) from public, anon;
grant execute on function public.admin_save_objection(jsonb) to authenticated;

create function public.admin_delete_objection(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_admin();
  delete from public.product_objections where id = p_id;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Bu e’tiroz allaqachon o‘chirilgan');
  end if;
end
$$;
revoke execute on function public.admin_delete_objection(uuid) from public, anon;
grant execute on function public.admin_delete_objection(uuid) to authenticated;
