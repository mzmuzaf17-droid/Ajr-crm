---
name: db-change
description: Supabase bazasiga har qanday o'zgarish (jadval, ustun, indeks, RLS policy, funksiya, trigger, view, cron) kiritishda qo'llanadigan qoidalar va tekshiruv ro'yxati. Migratsiya yozishdan oldin avtomatik ishlating.
---

# Baza o'zgarishi qoidalari

## Fayl
- Yangi migratsiya: `npx supabase migration new <qisqa_inglizcha_nom>`. Bir migratsiya — bitta mantiqiy o'zgarish.
- Commit qilingan migratsiyani hech qachon tahrirlamang (hook ham bloklaydi) — tuzatish uchun yangi migratsiya.
- O'zgarishdan keyin har doim:
  1. `npm run db:reset` — migratsiyalar noldan va seed;
  2. `npm run test:db` — pgTAP;
  3. `npm run db:types` — TypeScript turlari.

## Jadval
- `id uuid primary key default gen_random_uuid()`, `created_at timestamptz not null default now()`; o'zgaradigan jadvalda `updated_at` (trigger) va kerak bo'lsa `version int not null default 1`.
- Pul — `bigint` (so'm), vaqt — `timestamptz`, telefon — `text` (E.164) + CHECK `~ '^\+998[0-9]{9}$'`.
- Har tashqi kalit ustuniga indeks; filtrlash va tartiblash ustunlariga indeks; ochiq lidlar uchun qisman indeks.
- Spec'dagi CHECK cheklovlarini bazada yozing (ekranga ishonmang).

## RLS
- Darhol: `alter table ... enable row level security;`
- Policy'lar har rol uchun alohida va aniq: `to authenticated`, `using (...)`, `with check (...)`. `anon` uchun policy yo'q.
- Rol va xonani yordamchi funksiyalar orqali oling (`public.current_app_role()`, `public.current_room_id()`, `public.can_see_lead(id)`) — ular `stable`, `security definer`, `set search_path = ''`.
- Policy ichida `auth.uid()` ni `(select auth.uid())` ko'rinishida yozing (har qatorda qayta hisoblanmasin).
- `lead_events`, `audit_log`: faqat insert, update/delete policy yo'q.

## Funksiyalar (biznes qoidalari)
- Har biri bitta tranzaksiyada ishlaydi va xatoda tushunarli `raise exception` beradi (xabar kodi + o'zbekcha matn, masalan `'CALLBACK_DUE_REQUIRED: Avval kun va soatni tanlang'`).
- `security invoker` afzal. `security definer` kerak bo'lsa:
  - `set search_path = ''`;
  - barcha nomlar to'liq (`public.leads`);
  - boshida `auth.uid()` va rol tekshiruvi.
- Har funksiyadan keyin:
  ```sql
  revoke execute on function public.fn_name(...) from public, anon;
  grant execute on function public.fn_name(...) to authenticated;
  ```
- O'zgartiruvchi funksiyalar `p_version` qabul qiladi va mos kelmasa `VERSION_CONFLICT` xatosini beradi.
- Har o'zgarish `lead_events`ga yoziladi (actor, kind, data).

## View
- `create view ... with (security_invoker = true)`.
- Ekrandagi har bir raqam shu yerdan olinadi.

## Realtime
- Broadcast from Database: trigger ichida `realtime.broadcast_changes(...)` yoki `realtime.send(...)`, private kanallar (`room:<id>`, `user:<id>`, `lead:<id>`), `realtime.messages` jadvalida kanal bo'yicha RLS policy.

## Cron
- Supabase Cron (pg_cron): job nomi tushunarli; funksiya idempotent (ikki marta ishlasa ham bir xil natija, masalan `due_notified_at is null` sharti bilan).

## pgTAP test (har o'zgarishga)
- Fayl: `supabase/tests/database/<mavzu>.test.sql`, `begin; select plan(n); ... select * from finish(); rollback;`.
- Har rol uchun ruxsat va taqiqni tekshiring: `set local role authenticated; set local request.jwt.claims = '{"sub":"<uuid>"}';`.
- Funksiya uchun: muvaffaqiyatli holat va har bir xato sharti (`throws_ok`).
- Test ma'lumotlari faqat soxta.

## Tekshiruv
- Supabase MCP ulangan bo'lsa: `get_advisors` (security va performance) — ogohlantirish qolmasin yoki sababi `docs/decisions.md`da yozilsin.
- Bulutga qo'llash (`supabase db push`) Claude qilmaydi — Muzaffar qiladi.
