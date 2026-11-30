# AJR CRM

AJR Sedana uchun lid va operator ishini boshqaradigan CRM (MVP prototipi). Lid kelgan paytidan "Buyurtma chiqarildi" va ish boshqaruvchi tasdig'igacha.

- **Nima uchun:** `docs/intent.md` · **Nima:** `docs/spec.md` (AC-xx) · **Qanday:** `docs/plan.md` · **Ekranlar:** `docs/ui.md` · **Qarorlar:** `docs/decisions.md`
- Boshlash bo'yicha qo'llanma (Muzaffar uchun): `BOSHLASH.md`

## Tezkor ishga tushirish

```bash
npm ci
npm run dev          # http://localhost:3000 — demo baza bilan (soxta ma'lumot)
```

`DATABASE_URL` bo'sh bo'lsa, ilova o'zining ichidagi Postgres (PGlite) bilan ishlaydi va soxta ma'lumot yuklaydi. Har qayta ishga tushganda boshlang'ich holatga qaytadi.

Demo hisoblar (parol hammasida `demo12345`):

| Rol | Telefon |
|---|---|
| Operator, 2-xona, 1-smena | 90 111 11 11 |
| Operator, 2-xona, 2-smena | 90 222 22 22 |
| Ish boshqaruvchi, 2-xona | 90 000 00 03 |
| Direktor | 90 000 00 02 |
| Admin | 90 000 00 01 |

Demo webhook: `POST /api/inbound/demo-room2-tilda-key-000000001` (token: `demo-token`).

## Buyruqlar

| Buyruq | Nima qiladi |
|---|---|
| `npm run dev` | Lokal server |
| `npm run check` | lint + typecheck + unit + baza testlari |
| `npm run test:unit` | Vitest (sof funksiyalar) |
| `npm run test:db` | Migratsiyalar, biznes qoidalari, RLS (haqiqiy Postgres, WASM; Docker kerak emas) |
| `npm run build` + `npm run test:e2e` | Production build va Playwright oqimlari |
| `npm run test:load` | Yuklama sinovi: 5000 ariza va 100 000 lid (`docs/load-test.md`) |
| `npm run db:migrate` | Migratsiyalarni `DATABASE_URL`ga qo'llash (Airnet/Supabase) |

`npm run build` demo bazani bir marta yaratib, `.demo/` papkasiga saqlaydi (snapshot): har bir server nusxasi shuni yuklaydi.
`E2E_BASE_URL=https://ajr-crm-beige.vercel.app npm run test:e2e` — o'sha testlar Vercel demoga qarshi.

## Arxitektura (qisqacha)

- **Next.js 16** (App Router, Server Components, Server Actions, `proxy.ts`), Tailwind 4.
- **Postgres** — barcha biznes qoidalari SQL funksiyalarida (`supabase/migrations/*_functions.sql`), har biri bitta tranzaksiyada. Ekran jadvalni to'g'ridan-to'g'ri o'zgartira olmaydi.
- **RLS** — har bir so'rov foydalanuvchi nomidan `role authenticated` + `auth.uid()` bilan bajariladi. Telefon ustuni bazada yopiq, sog'liq javoblari alohida jadvalda.
- **Hisob-kitoblar** — `v_leads`, `v_queue`, `v_batch_stats`, `v_operator_stats`, `v_daily_metrics` view'larida: har raqam bitta joyda.
- **Muhitlar (D-34, D-36):** demo — PGlite; sinov — Supabase Cloud (faqat Postgres sifatida); prod — Airnet VPS'da oddiy Postgres + Docker (`docker-compose.example.yml`).
- **Rejalashtirilgan ishlar** — `public.run_jobs()`: `pg_cron` bo'lsa bazada, bo'lmasa `POST /api/cron` (har daqiqa).
- **Xavfsizlik:** admin uchun 2 bosqichli kirish (TOTP, `/mfa`), sozlamalar va eksport faqat shu bilan; Sentry'ga faqat texnik xato (telefon, ism, cookie, so'rov tanasi yuborilmaydi).
- **Ishga tushirish va favqulodda holatlar:** `docs/runbook.md` · operatorlar uchun: `docs/operator-qollanma.md`.

## Papkalar

```
src/app/            sahifalar (kirish, mijozlar, lid, xona, lidlar, hisobot, sozlamalar) va API
src/features/       domenlar: leads (kartochka, kanban, amallar), admin, auth, inbound
src/lib/            db (adapter, demo seed), auth, format, phone
supabase/           migrations (SQL), seed.sql (soxta)
tests/db, tests/e2e baza va brauzer testlari
```
