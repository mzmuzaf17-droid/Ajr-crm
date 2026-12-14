-- MVP plan step 2 (docs/loyiha.md 17): stages and loss reasons as admin-editable tables, plan columns, RLS for
-- logistics / courier / accountant. Additive only. New enum values are compared as text (see previous file).

-- ---------------------------------------------------------------- funnel stages (names and order; logic stays per code)
create table public.funnel_stages (
  code text primary key check (code in ('new', 'callback', 'no_answer', 'consulting', 'almost', 'confirmed', 'success', 'refused', 'invalid')),
  name text not null check (length(trim(name)) between 1 and 60),
  sort int not null,
  kind text not null check (kind in ('open', 'won', 'lost')),
  is_active boolean not null default true
);
insert into public.funnel_stages (code, name, sort, kind, is_active) values
  ('new', 'Yangi', 1, 'open', true),
  ('callback', 'Qayta aloqa', 2, 'open', true),
  ('no_answer', 'Aloqa o‘rnatilmadi', 3, 'open', true),
  ('consulting', 'Qaror qabul qilmoqda', 4, 'open', true),
  ('almost', 'Keyinroq oladi', 5, 'open', true),
  ('confirmed', 'Buyurtma', 6, 'open', true),
  ('success', 'Muvaffaqiyatli', 7, 'won', true),
  ('refused', 'Rad etildi', 8, 'lost', true),
  ('invalid', 'Spam', 9, 'lost', false);

-- ---------------------------------------------------------------- loss reasons
create table public.loss_reasons (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (length(trim(name)) between 1 and 60),
  -- Link to the old enum: lead functions still write leads.lost_reason; step 7 adds leads.loss_reason_id with the writer.
  code public.lost_reason unique,
  sort int not null default 0,
  is_active boolean not null default true
);
insert into public.loss_reasons (name, code, sort) values
  ('Qimmat', 'expensive', 1),
  ('Ishonmadi', 'distrust', 2),
  ('Boshqa joydan oldi', 'bought_elsewhere', 3),
  ('Kerak emas', 'not_needed', 4),
  ('Javob bermadi', null, 5),
  ('Boshqa', 'other', 6);

-- ---------------------------------------------------------------- plan columns
-- "Keyinroq oladi": the day the customer said they will buy.
alter table public.leads add column buy_later_on date;
-- Last application from this phone (1-week repeat rule, step 5).
alter table public.leads add column last_applied_at timestamptz not null default now();
update public.leads l set last_applied_at = greatest(l.created_at, coalesce(
  (select max(e.created_at) from public.lead_events e where e.lead_id = l.id and e.kind = 'repeat'), l.created_at));

-- Overdue callback warning sent to the ROP (3-day rule, step 8).
alter table public.tasks add column alerted_at timestamptz;

alter table public.orders
  add column courier_id uuid references public.users (id),
  add column course_days int check (course_days between 1 and 365),
  add column refuse_reason text check (length(refuse_reason) <= 500),
  add column approved_at timestamptz,
  add column approved_by uuid references public.users (id),
  add column handed_at timestamptz,
  add column handed_by uuid references public.users (id),
  add column closed_at timestamptz,
  add column closed_by uuid references public.users (id);
create index orders_courier_idx on public.orders (courier_id) where courier_id is not null;

-- ---------------------------------------------------------------- access
-- Which orders a role sees: sales roles through the lead; logistics — approved and later, every room;
-- courier — own; accountant — success. The order roles read orders only through security definer functions
-- (public.order_list), never the tables: table policies stay as before and keep their index use.
create or replace function public.can_see_order(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.orders o
    where o.id = p_order
      and case public.current_app_role()::text
        when 'logistics' then o.status::text in ('approved', 'handed', 'success', 'refused')
        when 'courier' then o.courier_id = auth.uid()
        when 'accountant' then o.status::text = 'success'
        else public.can_see_lead(o.lead_id)
      end
  )
$$;
revoke execute on function public.can_see_order(uuid) from public, anon;
grant execute on function public.can_see_order(uuid) to authenticated;

alter table public.funnel_stages enable row level security;
alter table public.loss_reasons enable row level security;
create policy funnel_stages_read on public.funnel_stages for select to authenticated using (public.current_app_role() is not null);
create policy loss_reasons_read on public.loss_reasons for select to authenticated using (public.current_app_role() is not null);
grant select on public.funnel_stages, public.loss_reasons to authenticated;

-- ---------------------------------------------------------------- products (plan, 5 items); ids kept, old orders stay linked
update public.products set name = 'Ajr for Men', sort = 2 where name = 'AJR Sedana Men';
update public.products set name = 'Ajr for Women', sort = 3 where name = 'AJR Sedana Women';
update public.products set name = 'Ajr for Kids', sort = 4 where name = 'AJR Sedana Kids';
update public.products set name = 'Ajr Omega 3-6-9', sort = 5 where name = 'AJR Sedana Omega';
update public.products set is_active = false, sort = 99 where name = 'Ocean Estet for Men';
insert into public.products (name, price, sort) values ('Ajr Qora Sedana', 400000, 1) on conflict (name) do nothing;
