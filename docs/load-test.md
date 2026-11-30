# load-test.md — Yuklama sinovi (AC-95)

> Buyruq: `npm run test:load` (`tests/load/load.test.ts`). Natija fayli: `test-results/load.json`.

## Sinov 1 — 2026-11-30, PGlite (prototip muhiti)

**Muhit:** PGlite (WASM'ga kompilyatsiya qilingan Postgres, bitta oqim) — Claude Code sinov konteyneri. Haqiqiy Postgres (Airnet VPS, 4 CPU) odatda bundan tezroq.

**Ma'lumot:** demo seed + 5000 ta ariza (kunlik yuklama) + 100 000 ta soxta lid (3 ta operator, 90 kunga taqsimlangan, ochiq/yopiq aralash, ochiq qayta qo'ng'iroqlarda vazifa) — jami **105 031 lid**.

| O'lchov | Natija | Chegara (spec 10) |
|---|---|---|
| 5000 arizani `ingest_application()` orqali qabul qilish | **6,0 s** (1 ariza ≈ 1,2 ms) | kuniga 5000 = har 17 s da 1 ta → ~14 000 marta zaxira |
| Operator navbati (`v_queue`, 200 qator) | p95 **431 ms** | sahifa p95 < 1,5 s |
| Barcha lidlar: 50 qator + "Jami" (ish boshqaruvchi) | p95 **47 ms** | < 1,5 s |
| Taqsimlanmagan lidlar (rahbar paneli) | p95 **499 ms** | < 1,5 s |
| Kunlik hisobot, 14 kun (direktor) | p95 **334 ms** | — |
| Analitika, 30 kun: bog'lanish tezligi (S19) | p95 **180 ms** | — (ish vaqti daqiqalari lidga bir marta yoziladi; avval qatorma-qator hisoblash 65 s edi) |
| Analitika, 30 kun: voronka samaradorligi (S19, S22 dan keyin ham) | p95 **240 ms** | — |
| Analitika, 30 kun: yo'qotish sabablari (S19) | p95 **99 ms** | — |

Natija: **o'tdi** (so'rov vaqtlari sahifa chegarasining ⅓ qismidan kam).

Sinov paytida topilgan va tuzatilgan narsalar:
- RLS sharti har qatorda funksiya chaqirgan — rol, xona va foydalanuvchi endi so'rov boshida bir marta hisoblanadi (indeks ishlaydi), migratsiya `20261130000300_perf.sql`.
- Kunlik hisobotdagi M6 har kun uchun qayta sanalgan — bir marta yig'ilib qo'shiladi.
- "Jami" soni og'ir `v_leads` ko'rinishidan emas, `leads` jadvalidan sanaladi.
- So'rovlar chegarasi (bitta manbadan daqiqasiga 120 ta) haqiqatan ishlaydi: sinovda 120-arizadan keyin `RATE_LIMIT` qaytardi.

## Pilotdan oldin (S16, Muzaffar)

Xuddi shu sinovni **Airnet VPS'da** haqiqiy Postgres bilan takrorlash: sinov uchun alohida baza yarating (prod emas!) va
`DATABASE_URL=… npm run test:load` o'rniga `scripts/db-migrate.mjs --seed` + shu fayldagi so'rovlarni `psql`da `\timing` bilan tekshiring. Natijani pastdagi jadvalga yozing.

| Sana | Muhit | Navbat p95 | Ro'yxat p95 | Rahbar paneli p95 | Izoh |
|---|---|---|---|---|---|
| | Airnet VPS | | | | |
