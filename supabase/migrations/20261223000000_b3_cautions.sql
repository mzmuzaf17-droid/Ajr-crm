-- B3.1 (docs/loyiha.md 17): questionnaire warnings on the lead card.
-- The admin writes caution rules per product (pregnancy, chronic illness, allergy, age range).
-- lead_cautions() compares them with the customer's questionnaire. It only warns; it never blocks a sale.
-- Health answers stay in customer_profile: nothing is copied, logged or exported.

create table public.product_cautions (
  product_id uuid primary key references public.products (id) on delete cascade,
  pregnancy text check (length(pregnancy) <= 300),
  chronic text check (length(chronic) <= 300),
  allergy text check (length(allergy) <= 300),
  min_age integer check (min_age between 0 and 120),
  max_age integer check (max_age between 0 and 120),
  age_note text check (length(age_note) <= 300),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.users (id),
  check (min_age is null or max_age is null or min_age <= max_age)
);
alter table public.product_cautions enable row level security;
create policy product_cautions_read on public.product_cautions for select to authenticated
  using ((select public.current_app_role()) is not null);
revoke all on public.product_cautions from public, anon, authenticated;
grant select on public.product_cautions to authenticated;

-- p: {product_id, pregnancy, chronic, allergy, min_age, max_age, age_note}. The whole rule is replaced; all empty = removed.
create function public.admin_save_product_caution(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  u public.users := app_private.require_admin();
  v_product uuid := nullif(p ->> 'product_id', '')::uuid;
  v_pregnancy text := nullif(btrim(coalesce(p ->> 'pregnancy', '')), '');
  v_chronic text := nullif(btrim(coalesce(p ->> 'chronic', '')), '');
  v_allergy text := nullif(btrim(coalesce(p ->> 'allergy', '')), '');
  v_note text := nullif(btrim(coalesce(p ->> 'age_note', '')), '');
  v_min int := nullif(p ->> 'min_age', '')::int;
  v_max int := nullif(p ->> 'max_age', '')::int;
begin
  perform 1 from public.products where id = v_product;
  if not found then
    perform app_private.fail('NOT_FOUND', 'Mahsulot topilmadi');
  end if;
  if greatest(length(v_pregnancy), length(v_chronic), length(v_allergy), length(v_note)) > 300 then
    perform app_private.fail('CAUTION_LONG', 'Har qoida 300 belgidan oshmasin');
  end if;
  if v_min not between 0 and 120 or v_max not between 0 and 120 or v_min > v_max then
    perform app_private.fail('CAUTION_AGE', 'Yosh chegarasi noto‘g‘ri (0–120, «dan» «gacha»dan katta bo‘lmasin)');
  end if;
  if v_note is not null and v_min is null and v_max is null then
    perform app_private.fail('CAUTION_AGE', 'Yosh izohi uchun yosh chegarasini ham yozing');
  end if;

  if coalesce(v_pregnancy, v_chronic, v_allergy, v_min::text, v_max::text) is null then
    delete from public.product_cautions where product_id = v_product;
    return;
  end if;
  insert into public.product_cautions as c
    (product_id, pregnancy, chronic, allergy, min_age, max_age, age_note, updated_by)
  values (v_product, v_pregnancy, v_chronic, v_allergy, v_min, v_max, v_note, u.id)
  on conflict (product_id) do update set
    pregnancy = excluded.pregnancy, chronic = excluded.chronic, allergy = excluded.allergy,
    min_age = excluded.min_age, max_age = excluded.max_age, age_note = excluded.age_note,
    updated_at = now(), updated_by = excluded.updated_by;
end
$$;
revoke execute on function public.admin_save_product_caution(jsonb) from public, anon;
grant execute on function public.admin_save_product_caution(jsonb) to authenticated;

-- Is a free-text answer a plain "no" ("yo'q", "hozir yo'q", "-", "нет")? Only whole answers count:
-- "yo'q, lekin bosimi bor" is not a "no". Unclear answers ("yo'q?", only "emizmaydi") warn, on purpose.
create function app_private.answer_is_no(p text) returns boolean
language sql immutable set search_path = '' as $$
  select btrim(p) ~ '^[-–—]+$' or s.v ~ ('^(' ||
    '((hozir|hozircha|hech|qanday|umuman|surunkali|kasallik|kasalligi|kasalliklari|allergiya|allergiyasi|homiladorlik|emizish) )*' ||
      '(yoq|yo q|no|net|0|[Нн][Ее][Тт]|[Йй][ЎўУу][ҚқКк])' ||
    '|homilador emas (va )?(emizmaydi|emizmayapti)' ||
    ')$')
  from (select btrim(regexp_replace(
    regexp_replace(lower(p), '[''‘’ʻʼ`´]', '', 'g'), '[[:space:].,;:!()/–—-]+', ' ', 'g')) as v) s
$$;

-- Warnings of one lead for every product (product_id null = no product chosen yet; the card picks the rows it needs).
-- status: 'warn' — a risky answer or an age outside the range; 'ask' — the product has a rule but the answer is empty.
create function public.lead_cautions(p_lead uuid)
returns table (product_id uuid, kind text, status text, answer text, rule text)
language sql stable security definer set search_path = '' as $$
  with me as (
    select c.age, c.gender, c.pregnancy, c.chronic, c.allergy
    from public.leads l left join public.customer_profile c on c.customer_id = l.customer_id
    where l.id = p_lead and public.can_see_lead(l.id)
  ), target as (
    select id from public.products union all select null
  )
  select t.id, a.kind, case when a.answer is null then 'ask' else 'warn' end, a.answer, a.rule
  from me cross join target t
  left join public.product_cautions r on r.product_id = t.id
  cross join lateral (values
    ('pregnancy', nullif(btrim(me.pregnancy), ''), r.pregnancy),
    ('chronic', nullif(btrim(me.chronic), ''), r.chronic),
    ('allergy', nullif(btrim(me.allergy), ''), r.allergy)
  ) a (kind, answer, rule)
  where case
    when a.answer is not null then not app_private.answer_is_no(a.answer)
    else a.rule is not null and not (a.kind = 'pregnancy' and me.gender is not distinct from 'erkak')
  end
  union all
  select r.product_id, 'age', case when me.age is null then 'ask' else 'warn' end, me.age::text,
    case
      when r.max_age is null then r.min_age || ' yoshdan'
      when r.min_age is null then r.max_age || ' yoshgacha'
      else r.min_age || '–' || r.max_age || ' yosh uchun'
    end || coalesce('. ' || r.age_note, '')
  from me join public.product_cautions r on r.min_age is not null or r.max_age is not null
  where me.age is null or me.age < r.min_age or me.age > r.max_age
$$;
revoke execute on function public.lead_cautions(uuid) from public, anon;
grant execute on function public.lead_cautions(uuid) to authenticated;
