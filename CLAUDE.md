# AJR CRM

BAD sotuv markazi uchun CRM (keyin ERP). Hozir: 1 operator. Yagona hujjat: `docs/loyiha.md` (C1–C9 tayyor; v2.1 — 11-bo'lim). Karta dizayni: `docs/design/kartochka/` (B2). `docs/archive/v1/` — eski, amal qilmaydi; o'qima.

## Stack
Next.js (App Router, TS strict, `src/proxy.ts`) · Postgres (qoidalar SQL funksiyalarida, view) · bcrypt + imzolangan cookie · Tailwind · zod · Vitest (+PGlite) · Playwright. `DATABASE_URL` bo'lmasa ichki PGlite + soxta ma'lumot.

## Buyruqlar
`npm run dev` · `npm run check` (lint+typecheck+test) · `npm run test:db` · `npm run build && npm run test:e2e`
Migratsiya: yangi fayl `supabase/migrations/<YYYYMMDDHHMMSS>_<nom>.sql`; qo'llanganini tahrirlama.

## Qoidalar
- Ish `docs/loyiha.md`dagi bitta bo'lak doirasida; tashqarisi kerak bo'lsa — so'ra.
- Avval test, keyin kod. Test yiqilsa kodni tuzat. "Tayyor"dan oldin isbot: buyruq + natija.
- Biznes qoidalari (etap, vazifa, dubl) faqat Postgres funksiyalarida, bitta tranzaksiyada.
- Ekrandagi raqamlar view'dan; "Jami" butun filtr bo'yicha.
- Telefon hamma joyda to'liq ko'rinadi (qaror 2026-11-30); nusxalash `log_phone_copy` orqali tarixga yoziladi. Anketa (sog'liq) `customer_profile`da — eksport va loglarga tushmaydi.
- Kalitlar (`DATABASE_URL`, `SESSION_SECRET`) faqat serverda. `.env*` ni o'qima/yozma (`.env.example` mumkin).
- Faqat self-hosted'da ishlaydigan narsa (Vercel/Supabase'ga xos xususiyatlar yo'q).
- Haqiqiy mijoz ma'lumoti repoga tushmaydi.
- Ish tugab testlar o'tgach: PR och, CI yashil bo'lsa darhol `main`ga squash-merge qil — Vercel o'zi deploy qiladi; keyin deploy holatini tekshir (qaror 2026-12-19).

## Konvensiyalar
Kod/commit — ingliz tilida (Conventional Commits). UI matnlari va foydalanuvchiga javob — o'zbek (lotin), qisqa, oddiy so'zlar bilan. Vaqt `Asia/Tashkent`, pul `bigint` so'm, telefon `+998XXXXXXXXX`.
