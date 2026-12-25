# AJR CRM

BAD sotuv markazi uchun CRM (keyin ERP). Lid kelgandan "Buyurtma tasdiqlandi"gacha: Dashboard, Lidlar (Kanban / Ro'yxat), Vazifalar (3 ustun), Analitika (voronka), operator oyligi.

- Loyiha: `docs/loyiha.md` · Serverga chiqarish: `docs/deploy.md`

## Tezkor ishga tushirish

```bash
npm ci
npm run dev          # http://localhost:3000 — demo baza (soxta ma'lumot)
```

`DATABASE_URL` bo'sh bo'lsa, ilova ichki Postgres (PGlite) bilan ishlaydi va soxta ma'lumot yuklaydi.

Demo hisoblar: `operator` / `demo12345`, `admin` / `demo12345`.
Demo webhook: `POST /api/inbound/demo-website?token=demo-token` (`name`, `phone`).

## Buyruqlar

| Buyruq | Nima qiladi |
|---|---|
| `npm run dev` | Lokal server |
| `npm run check` | lint + typecheck + unit + baza testlari |
| `npm run test:db` | Migratsiyalar, biznes qoidalari, RLS (PGlite, Docker kerak emas) |
| `npm run test:load` | Tezlik: 8 000 soxta lid bilan har ekran so'rovi |
| `npm run build && npm run test:e2e` | Production build va Playwright oqimlari |
| `npm run db:migrate` | Migratsiyalarni `DATABASE_URL`ga qo'llash |
| `node scripts/create-user.mjs <login> "<Ism>" admin` | Serverda birinchi foydalanuvchi |
