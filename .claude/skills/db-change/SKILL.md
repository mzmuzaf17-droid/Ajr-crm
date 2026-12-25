---
name: db-change
description: Postgres bazasiga har qanday o'zgarish (jadval, ustun, indeks, RLS policy, funksiya, trigger, view, enum) kiritishda qo'llanadigan qoidalar va tekshiruv ro'yxati. Migratsiya yozishdan oldin avtomatik ishlating.
---

# Baza o'zgarishi qoidalari

Oddiy Postgres: Vercel sinovida bulutda, keyin o'z serverimizda. Faqat Supabase'da bor narsalar (Realtime, pg_cron, `supabase` CLI) ishlatilmaydi. Namuna: `supabase/migrations/20261218000100_b1_delivery.sql` va `tests/db/delivery.test.ts`.

## Migratsiya fayli
- Yangi fayl: `supabase/migrations/<YYYYMMDDHHMMSS>_<qisqa_inglizcha_nom>.sql`, vaqti oxirgi fayldan keyin. Bir migratsiya — bitta mantiqiy o'zgarish.
- **Fayl nomini `scripts/db-release-20261203.mjs` dagi `pending` ro'yxatiga qo'shing.** Aks holda production deploy "database baseline must be verified" xatosi bilan to'xtaydi. CI buni ushlamaydi.
- `main`ga merge qilingan migratsiya Vercel production build'ida **production bazaga o'zi qo'llanadi**. Shuning uchun faqat qo'shuvchi migratsiya yozing. Ma'lumot o'chadigan yoki o'zgaradigan ish (`drop table/column`, tur almashtirish, ommaviy `update`/`delete`) kerak bo'lsa — merge'dan oldin Muzaffardan so'rang.
- Commit qilingan migratsiyani hech qachon tahrirlamang (hook ham bloklaydi) — tuzatish uchun yangi migratsiya.
- Yangi enum qiymati (`alter type ... add value if not exists`) — alohida faylda. Production'da kutayotgan hamma migratsiya bitta tranzaksiyada qo'llanadi, shuning uchun shu relizdagi SQL yangi qiymatni darhol ishlatmasin (qatorga yozish, view, indeks). plpgsql funksiya ichida nomini yozish mumkin.

## Jadval
- `id uuid primary key default gen_random_uuid()`, `created_at timestamptz not null default now()`; o'zgaradigan jadvalda `updated_at` (uni funksiya yangilaydi).
- Pul — `bigint` (so'm), vaqt — `timestamptz`, telefon — `text` + CHECK `~ '^\+998[0-9]{9}$'`.
- Tashqi kalit, filtrlash va tartiblash ustunlariga kerakli indeks.
- `docs/loyiha.md`dagi cheklovlarni CHECK bilan bazada yozing (ekranga ishonmang).

## Ruxsat (RLS)
- Darhol: `alter table ... enable row level security;`
- Jadval yopiq boshlanadi: `revoke all on public.<jadval> from public, anon, authenticated;`, keyin faqat kerakli `grant select ... to authenticated`. `anon`ga hech narsa berilmaydi.
- Policy aniq: `for select to authenticated using (...)`. Operator faqat o'z lidini, ROP o'z xonasini, admin hammasini ko'radi.
- Policy ichida ruxsat funksiyasi faqat `(select …)` ichida, rol "ha/yo'q" shaklida: `(select public.current_app_role() = 'admin')`, `(select public.current_room_id())`, `(select auth.uid())`. Lidga tegishli jadval: `exists (select 1 from public.leads l where l.id = lead_id)`. `can_see_lead()` faqat funksiyalarda, policy'da emas: har qatorda chaqirilib, ko'p lidda ekranni sekinlashtiradi (`docs/loyiha.md` 18.1; `tests/db/access.test.ts` ushlaydi).
- Yozish — funksiya orqali; to'g'ridan-to'g'ri `insert/update/delete` ruxsati bermang (yagona istisno: `note_templates`da o'z qatorini o'chirish).
- `customers` va `sources` jadvallarida ruxsat ustunma-ustun berilgan: yangi ustun ekranda kerak bo'lsa, `grant select (<ustun>)` yozing. `sources.secret_hash` hech qachon ochilmaydi.
- Maxfiy narsa (parol, token xeshi) — `app_private` sxemasida.

## Funksiyalar (biznes qoidalari)
- Har biri bitta tranzaksiyada ishlaydi. Xato: `perform app_private.fail('KOD', 'O‘zbekcha matn')` — ekranga shu matn chiqadi.
- Ma'lumotni o'zgartiradigan funksiya — `security definer`; faqat o'qiydigani — odatda `security invoker`. Ikkalasida ham `set search_path = ''` va to'liq nomlar (`public.leads`).
- `security definer` funksiya boshida ruxsatni tekshiradi: `app_private.require_user()`, `require_admin()` yoki `require_rop_of(room)`; lid bo'lsa — `app_private.lead_for_change(lead)` (ko'rish huquqini tekshiradi va qatorni bloklaydi).
- Har yangi funksiyadan keyin:
  ```sql
  revoke execute on function public.fn_name(...) from public, anon;
  grant execute on function public.fn_name(...) to authenticated;
  ```
  `app_private` funksiyalari `authenticated`ga yopiq, ularni faqat `security definer` funksiya chaqira oladi.
- Eski oynadan yozishni to'xtatish: `expected_version` qabul qiling va mos kelmasa `STALE_...` xatosini bering (`change_stage`, `set_order_delivery` kabi).
- Lidga tegadigan har o'zgarish tarixga yoziladi: `app_private.event(...)`. Anketa javoblari (`customer_profile`) tarixga yozilmaydi.

## View
- `create or replace view ... with (security_invoker = true)`; yangi ustunlar faqat oxiriga qo'shiladi.
- Ekrandagi har bir raqam view yoki funksiyadan olinadi.
- TypeScript turlari avtomatik yaratilmaydi: o'zgargan ustunni tegishli `queries.ts` da qo'lda yangilang.

## Test (har o'zgarishga)
- Fayl: `tests/db/<mavzu>.test.ts`. `freshDb()` hamma migratsiyani noldan qo'llaydi, `asUser(db, DEMO_USERS.operator, ...)` foydalanuvchi nomidan ishlaydi va oxirida hammasini qaytaradi.
- Har rol (operator, ROP, admin) uchun ruxsat **va** taqiqni tekshiring; funksiya uchun — muvaffaqiyatli holat va har bir xato kodi.
- Bitta fayl: `npx vitest run --project db tests/db/<mavzu>.test.ts`; oxirida `npm run test:db`.
- Test ma'lumotlari faqat soxta.

## Tekshiruv
- [ ] `npm run check` va `npm run test:load` yashil.
- [ ] Fayl nomi `pending` ro'yxatida.
- [ ] Migratsiya faqat qo'shuvchi (yoki Muzaffar rozi bo'lgan).
- [ ] `security-reviewer` agenti ko'rib chiqqan.
