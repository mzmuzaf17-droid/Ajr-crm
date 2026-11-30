# plan.md — Qanday quramiz

> Bu hujjat `docs/spec.md`ni bajarish tartibi. Har bir **bo'lak** (slice) — ekrandan bazagacha bitta to'liq xatti-harakat, bitta tarmoq (branch), bitta PR.
> Bo'lakni boshlash: Claude Code'da `/slice S03`. Bo'lak tugagach: `/kun-yakuni`.
> Progress shu faylning oxiridagi jadvalda belgilanadi.

## 0. Arxitektura

### 0.1 Texnologiyalar
| Qism | Tanlov |
|---|---|
| Ilova | Next.js 16 (App Router, TypeScript `strict`), Node.js LTS |
| UI | Tailwind CSS + shadcn/ui, lucide-react, next-themes, sonner |
| Baza, auth, realtime | Supabase: Postgres, Auth (telefon → ichki email), RLS, Realtime **Broadcast from Database** (private kanallar), Supabase Cron (pg_cron) |
| Supabase kliyenti | `@supabase/supabase-js` + `@supabase/ssr`; seansni yangilash Next 16 `proxy.ts` orqali |
| Validatsiya | zod (har bir server action va route kirishida) |
| Testlar | pgTAP (`supabase test db`) — RLS, funksiyalar, triggerlar; Vitest — sof funksiyalar; Playwright — foydalanuvchi oqimlari |
| Xatolar | Sentry (`@sentry/nextjs`), prod'da ham; shaxsiy ma'lumot yuborilmaydi (`Q-13`) |
| Hosting | Sinov: Vercel (preview har PR uchun) + Supabase Cloud. Prod: O'zbekistonda Airnet serveri — Next.js (`output: 'standalone'`, Docker) + self-hosted Supabase (Docker Compose) (D-34) |
| CI | GitHub Actions: lint, typecheck, unit, db testlar, e2e |

### 0.2 Papka tuzilmasi
```
src/
  app/
    (auth)/kirish, (auth)/parol
    (app)/mijozlar, (app)/lid/[id], (app)/lid/yangi, (app)/xona,
    (app)/lidlar, (app)/xonasiz, (app)/hisobot, (app)/sozlamalar/*
    api/inbound/[sourceKey]/route.ts
  features/<domain>/        # leads, tasks, chat, notifications, rooms, products, reports, auth
    components/  actions.ts  queries.ts  schema.ts  *.test.ts
  components/ui/            # shadcn
  lib/
    supabase/{server,client,proxy,admin}.ts   # admin.ts — faqat serverda, secret key
    phone.ts  format.ts  time.ts  database.types.ts (generatsiya)
proxy.ts
supabase/
  migrations/  seed.sql  tests/database/*.test.sql  config.toml
tests/e2e/*.spec.ts
docs/
```

### 0.3 Asosiy qoidalar
1. **Biznes qoidalari bazada.** Etap o'zgarishi, biriktirish, dublikat, ariza qabul qilish — Postgres funksiyalari (bitta tranzaksiya). Next.js server action'lari faqat kirishni zod bilan tekshiradi va funksiyani chaqiradi.
2. **Ekran bazaga foydalanuvchi seansi bilan boradi** (RLS ishlaydi). `admin.ts` (secret key) faqat webhook route va admin amallarida.
3. **O'qish — Server Components**, o'zgartirish — Server Actions, jonli yangilanish — Realtime Broadcast → `router.refresh()` yoki lokal holat.
4. **Bitta raqam — bitta view.** Ekrandagi har bir hisob `view`dan olinadi (spec 4.2, 11).
5. **Migratsiyalar faqat yangi fayl bilan.** Qo'llangan migratsiya tahrirlanmaydi.
6. **Testlar avval** (TDD): har AC uchun avval yiqiladigan test, keyin kod.

### 0.4 Muhitlar
| Muhit | Nima | Kim yangilaydi |
|---|---|---|
| Lokal | `supabase start` (Docker Desktop) + `npm run dev` | Claude Code |
| Sinov (bulut) | Supabase Cloud `ajr-crm-dev` + Vercel preview; **faqat soxta ma'lumot** | Muzaffar (`supabase db push`) |
| Production | O'zbekistonda Airnet serveri: self-hosted Supabase + Next.js (Docker); haqiqiy ma'lumot | Faqat Muzaffar, `docs/runbook.md` checklist bilan |

Supabase MCP faqat **dev** loyihaga, **read_only** rejimda ulanadi.

### 0.5 Buyruqlar (S00 da `package.json`ga qo'shiladi)
| Buyruq | Nima qiladi |
|---|---|
| `npm run dev` | Lokal server |
| `npm run lint` | ESLint |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run test:unit` | Vitest |
| `npm run test:db` | `supabase test db` (pgTAP) |
| `npm run test:e2e` | Playwright |
| `npm run check` | lint + typecheck + test:unit + test:db |
| `npm run db:reset` | `supabase db reset` (migratsiya + seed) |
| `npm run db:types` | `supabase gen types typescript --local > src/lib/database.types.ts` |

## 1. Darvozalar

| Darvoza | Qachon | Shart |
|---|---|---|
| G0 | S00 dan oldin | `intent.md` direktor tomonidan tasdiqlangan; A01–A22 ko'rib chiqilgan |
| G1 | S04 dan keyin | Tilda va qo'lda kiritilgan lid to'g'ri xonaga tushadi; dublikat ishlaydi; RLS testlari yashil |
| G2 | S11 dan keyin (S17 bilan) | Operator lidni boshidan oxirigacha yopa oladi; ish boshqaruvchi buyurtmani tasdiqlaydi yoki qaytaradi; qizil qoida ishlaydi; Muzaffar test muhitida o'zi bosib ko'rgan |
| G3 | S15 dan keyin | Rahbar paneli va hisobot raqamlari view bilan bir xil; barcha AC testlari yashil |
| G4 | S16 dan keyin (pilot) | Yuklama sinovi, xavfsizlik ko'rigi, zaxira tiklash sinovi, runbook, yurist javobi (Q-01) |

## 2. Bo'laklar

Har bo'lak formati: **Maqsad · AC · Vazifalar (tartib bilan) · Isbot**.
Qurish tartibi: S00 … S10, **S17**, S11 … S16 (S17 keyin qo'shilgan, D-25).
Tavsiya: G1 darvozasidan keyin (S04) Airnet'da bir marta sinov o'rnatish — self-hosted muhitdagi muammolar pilot oldidan emas, erta chiqsin (Q-12 javobidan keyin).

### S00 — Loyiha skeleti
- **Maqsad:** bo'sh, lekin to'liq sozlangan loyiha: CI yashil.
- **Vazifalar:**
  1. `create-next-app` (TypeScript, Tailwind, ESLint, App Router, `src/`), Prettier, shadcn init, Inter, next-themes.
  2. Vitest, Playwright (Chromium), `@supabase/supabase-js`, `@supabase/ssr`, zod, react-hook-form.
  3. `supabase` CLI'ni devDependency qilib o'rnatish, `npx supabase init`, `npx supabase start`. `.env.local`ni Muzaffar `.env.example`dan o'zi yaratadi (Claude `.env` fayllarga tegmaydi) — unga `npx supabase status` chiqishidan qaysi qiymat qayerga yozilishini ayting.
  4. `package.json` buyruqlari (0.5); `.github/workflows/ci.yml` yashil. CI'ga e2e job qo'shing: lokal Supabase kalitlarini `supabase status -o env` dan olib, Playwright'ni ishga tushiradi.
  5. Sentry wizard (DSN keyin qo'yiladi); shaxsiy ma'lumot yuborilmasligi (`sendDefaultPii: false`, `beforeSend` tozalash).
  6. `next.config`da `output: 'standalone'`, `Dockerfile` va `docker-compose.example.yml` (Airnet uchun namuna; D-34). Compose'da faqat kerakli Supabase servislari, 6 GB RAM'ga sig'adigan sozlama (D-35). CI'da Docker image yig'ilishini tekshirish.
  7. Bitta smoke test: Vitest (`format.ts` uchun), Playwright (bosh sahifa ochiladi).
- **Isbot:** `npm run check` va `npm run test:e2e` natijasi; CI havolasi.

### S01 — Baza asosi va RLS
- **AC:** AC-03, AC-04, AC-05, AC-90 (asos).
- **Vazifalar:**
  1. Enum'lar, jadvallar (spec 4.1), CHECK va indekslar — bir nechta kichik migratsiya.
  2. Har jadvalda RLS + policy'lar; yordamchi funksiyalar: `current_app_role()`, `current_room_id()`, `can_see_lead(lead_id)` (`stable`, `security definer`, `search_path = ''`, `anon`dan yopiq). Diqqat: `current_role` Postgres'da band nom — ishlatmang.
  3. `lead_events`, `audit_log` — faqat insert. Nozik ma'lumot: `customers.phone_e164` ustunini `authenticated`dan yopish, `phone_masked` generated ustun, `get_full_phone(lead_id)`, `lead_private` jadvali (spec 9.6).
  4. Seed: 2 xona, 1 admin, 1 direktor, 2 ish boshqaruvchi, 4 operator (soxta), 6 mahsulot (namuna narxlar: asl, lid, standart, baza, eng past), operatorlarga smena, rad sabablari, viloyatlar/tumanlar, 3 manba.
  5. pgTAP: har jadval × 4 rol × select/insert/update/delete.
  6. `npm run db:types`.
- **Isbot:** `npm run test:db` chiqishi (testlar soni, hammasi ok); Supabase advisors'da xavfsizlik ogohlantirishi yo'q.

### S02 — Kirish va xodimlar
- **AC:** AC-01, AC-02.
- **Vazifalar:** `proxy.ts` seans yangilash; `/kirish` (telefon → ichki email `p998XXXXXXXXX@ajr.local`); `/parol` majburiy almashtirish; rol bo'yicha bosh sahifa; admin uchun "Xodim qo'shish" server action (secret key, vaqtinchalik parol bir marta); Supabase'da ochiq ro'yxatdan o'tish o'chirilgan.
- **Isbot:** Playwright: admin xodim yaratadi → xodim kiradi → parolni almashtiradi → `/mijozlar`.

### S03 — Webhook orqali lid qabul qilish
- **AC:** AC-10, AC-11 (bazaga yozilishi), AC-12, AC-13, AC-14, AC-15, AC-16, AC-18.
- **Vazifalar:**
  1. Vitest: `normalizePhone()` (spec 6.8 barcha ko'rinishlar), `parseInbound()` (Tilda form-data, JSON).
  2. pgTAP: `ingest_application()` — yangi mijoz, eski mijoz (`returning_customer`: yangi lid + belgi, avtomatik qo'shish yo'q), idempotentlik, xonasiz.
  3. Funksiya va route `/api/inbound/[sourceKey]`, token tekshirish, so'rov chegarasi.
  4. Seed'ga sinov manbasi; `scripts/send-test-lead.mjs` (lokal sinov uchun).
- **Isbot:** test natijalari + curl bilan yuborilgan namunaviy so'rov va bazadagi natija.

### S04 — Yangi lid (qo'lda / kiruvchi qo'ng'iroq) va xonasiz lidlar
- **AC:** AC-14 (ekran), AC-17.
- **Vazifalar:** `/lid/yangi` forma (telefon kiritilishi bilan dublikat tekshiruvi, debounce), operator ochsa o'ziga biriktirish; `/xonasiz` (admin) va "xonaga yuborish".
- **Isbot:** Playwright oqimi + skrinshot. **→ G1 darvozasi.**

### S05 — Rahbar paneli: taqsimlash
- **AC:** AC-11 (ekranda jonli), AC-15 ("Eski mijoz" belgisi ekranda), AC-20, AC-21, AC-22, AC-25.
- **Vazifalar:** `assign_leads(lead_ids[], operator_id)` funksiyasi (partiya yaratadi); taqsimlanmagan ro'yxat kutish vaqti bilan; checkbox + operator tanlash; Realtime kanal `room:{id}` (Broadcast from Database, private, `realtime.messages` policy); "Eski mijoz" belgisi va qisqa ma'lumot; 1 lid xarajatini (`rooms.lead_cost`) o'zgartirish.
- **Isbot:** pgTAP (day_closed operatorga rad), Playwright (5 lid → 1 partiya), ikkinchi brauzerda yangi lid 10 s ichida paydo bo'lishi.

### S06 — Mijozlarim: navbat, kanban, ro'yxat
- **AC:** AC-30, AC-31, AC-39 (ko'rinishi), AC-60 (ro'yxat jami).
- **Vazifalar:** `lead_health` view; navbat tartibi (spec 7.3); kanban 5 ustun; ro'yxat (server sahifalash, URL parametrlari); "Ishdaman / Kun yopildi" + `work_sessions`; telefon faqat `phone_masked`dan (to'liq raqam ro'yxatga hech qachon kelmasligini pgTAP bilan tekshirish).
- **Isbot:** Playwright 3 ko'rinish; skrinshot 1440px va 1280px.

### S07 — Lid kartochkasi: ko'rinish, tarix, qo'ng'iroq
- **AC:** AC-32, AC-42, AC-43.
- **Vazifalar:** 20/80 maket (ui.md 6.3); qo'ng'iroq tugmasi `get_full_phone()` orqali (huquq bo'lmasa tugma yo'q); ma'lumot maydonlarini joyida tahrirlash (`update_lead_fields`, `version`); lenta (`lead_events` + `messages` birga, vaqt bo'yicha); `log_call_attempt()`; `‹ ›` navigatsiya; yumshoq qulf; qo'ng'iroq bloki uchun bo'sh joy.
- **Isbot:** pgTAP (version mos kelmasa rad), Playwright (urinish hisoblanadi, ikki brauzerda qulf).

### S08 — Etap chizig'i, Qayta qo'ng'iroq, Ko'tarmadi jadvali
- **AC:** AC-33, AC-38, AC-40, AC-45, AC-48.
- **Vazifalar:** `change_stage()` funksiyasi (spec 5.2, hozircha no_answer/callback/reopen); etap chizig'i komponenti; Qayta qo'ng'iroq oynasi (soat bo'yicha yuklama `operator_hour_load(date)`); Ko'tarmadi jadvali (`next_retry_at()` — Vitest + pgTAP, operator smenasiga surish, D-26); Supabase Cron: har daqiqa `notify_due_tasks()`, har soat `auto_close_unreachable()`.
- **Isbot:** jadval uchun jadvalli test (urinish № → kutilgan vaqt); Playwright oqimi.

### S09 — Savat va Buyurtmaga o'tkazish
- **AC:** AC-34, AC-41, AC-47.
- **Vazifalar:** `set_cart_item()` (narx turi, qo'lda narx `>= min_price`, `price_changed` hodisasi); mahsulot oynasi (ui.md); buyurtma tekshiruv oynasi; `change_stage(... 'ordered')` — tekshiruv, `order_total` muzlatish; `ord_pattern` sozlamasi.
- **Isbot:** pgTAP (to'liq emas → rad; to'liq → ordered, summa to'g'ri), Playwright (yetishmagan maydonni to'ldirib o'tkazish).

### S10 — Yo'qotildi va Qayta ochish
- **AC:** AC-35, AC-36, AC-37, AC-38, AC-44.
- **Vazifalar:** `change_stage(... 'lost')` barcha turlari; "Yo'qotildi ▾" menyusi; Rad etdi oynasi; yopilganda vazifalar yopilishi; Qayta ochish (faqat yo'qotilgan lid); kanbanda sudrash → tegishli oyna (D-29).
- **Isbot:** pgTAP (har tur uchun shartlar), Playwright.

### S17 — Buyurtmani tasdiqlash (D-25) · S10 dan keyin, S11 dan oldin quriladi
- **AC:** AC-26, AC-27, AC-28, AC-29.
- **Vazifalar:** `order_review` ustuni va CHECK; `review_order()` (tasdiqlash / qaytarish: sabab + vaqt, callback vazifa); tasdiqlangan lidni o'zgartirishni bazada taqiqlash (admindan tashqari); `order_pending`, `order_rejected` bildirishnomalari; rahbar panelida "Tasdiq kutayotgan buyurtmalar"; kartochka va kanbanda holat belgisi.
- **Isbot:** pgTAP (huquqlar, qaytarish shartlari, tasdiqlangandan keyin rad), Playwright (operator chiqaradi → ish boshqaruvchi qaytaradi → operator qayta chiqaradi → tasdiqlanadi).

### S18 — Operator oynasi: qidiruv, saqlangan filtr, kanban summasi va vaqti, teglar (D-37) · S17 dan keyin
- **AC:** AC-100, AC-101, AC-102, AC-103, AC-104, AC-105 (AC-42 ni to'ldiradi).
- **Vazifalar:**
  1. Migratsiya: `leads.stage_changed_at` (trigger, tarixdan to'ldirish); `tags`, `lead_tags`, `saved_filters` jadvallari + RLS; `set_lead_tags()`, `save_filter()`, `delete_filter()`, `admin_save_tag()`; `v_leads`ga `stage_changed_at`, `deal_value`, `tags` ustunlari.
  2. `/mijozlar` Kanban va Ro'yxat: qidiruv, filtr paneli (etap, manba, sana, teg), saqlangan filtrlar.
  3. Kanban: ustunda soni + summa, kartochkada etap vaqti va teglar.
  4. Lid kartochkasi: teglar (qo'yish/olib tashlash), `‹ ›` filtr bo'yicha (`?from=`).
  5. Sozlamalar: "Teglar" bo'limi (admin).
- **Isbot:** baza testlari (RLS, huquqlar, summa = to'g'ridan-to'g'ri SQL), Playwright (qidiruv, filtr saqlash/qo'llash, teg qo'yish, `‹ ›` filtr bo'yicha), 1280px skrinshot.

### S19 — Tezkor analitika va qulayliklar (D-38) · S18 dan keyin
- **AC:** AC-110 – AC-116.
- **Vazifalar:** `app_private.work_minutes()` (ish vaqti daqiqalari); `v_speed_to_lead`, `v_funnel`, `v_lost_reasons` (yoki davr parametrli `security invoker` funksiyalar); hisobotda "Analitika" bo'limi; tayyor filtrlar (`filters.ts`); kartochka tarix filtri va qidiruv; `leads.pinned_note` + `set_pinned_note()`; bildirishnomalarni guruhlash.
- **Isbot:** baza testlari (raqam = to'g'ridan-to'g'ri SQL, ish vaqti chegaralari), unit (filtrlar), Playwright.

### S20 — Fayldan import (D-38)
- **AC:** AC-120 – AC-122.
- **Vazifalar:** `imports` jadvali + RLS; CSV/XLSX o'qish (serverda, hajm va qator chegarasi); ustunlarni tanish (FB forma); "Ko'rib chiqish" va tasdiqlash; `import_application()` (ichida `ingest_application` qoidalari); sozlamalar va rahbar panelida "Import".
- **Isbot:** unit (parser: FB CSV, xato qatorlar), baza testlari (dublikat, eski mijoz, takror import, huquqlar), Playwright.

### S21 — Reja, reyting, davomat (D-38)
- **AC:** AC-130 – AC-133.
- **Vazifalar:** `operator_plans` jadvali + RLS + `admin_set_plan()`; `v_plan_progress`, `v_rating`; `work_sessions`dan kunlik kelish va kechikish (`v_attendance`); operator sahifasida "Mening rejam" va reyting; rahbar panelida davomat; sozlamalarda reja.
- **Isbot:** baza testlari (ish kunlari, yaxlitlash, reyting tartibi, kechikish chegarasi), Playwright.

### S22 — Skript, qaytarish, yo'qotilganlar hovuzi (D-38)
- **AC:** AC-140 – AC-142.
- **Vazifalar:** `call_script_steps` + `admin_save_script_step()`; kartochkada "Skript" paneli; `undo_stage_change(lead_id, event_id)` (30 s, bekor qilingan vazifalarni tiklash); etap o'zgargach "↩ Qaytarish" xabari; `/yoqotilganlar` (manager/admin) va ommaviy qayta ochish (`reopen_to_operator()`).
- **Isbot:** baza testlari (qaytarish shartlari, vazifalar tiklanishi, hovuz huquqlari), Playwright.

### S23 — Operator oynasi v2: ishlashga tayyor (D-39) · S22 dan keyin
- **AC:** AC-150 – AC-155.
- **Vazifalar:**
  1. Dizayn tokenlari: Onest shrifti, "Tungi" palitra (siyoh-ko'k fon, binafsha asosiy rang, pul uchun oltin), standart mavzu — Tungi.
  2. Qobiq: yozuvli guruhlangan yig'iladigan menyu, foydalanuvchi menyusi, Ctrl+K qidiruv (`search_leads` — RLS bilan, ism / telefon / oxirgi 4 raqam).
  3. Operator bosh sahifasi `/`: "Keyingi lid" + qo'ng'iroq, davomat, reja, reyting, bugungi vazifalar, ko'rsatkichlar.
  4. "Vazifalarim": bo'limlar, Bajarildi / Ko'chirish, hafta ko'rinishi.
  5. `DateField` — o'zbekcha kalendar; operator ekranlaridagi brauzer sana maydonlari almashtiriladi.
  6. Operator ekranlarini yangi dizaynda sayqallash; e2e testlar va 1440/1280 skrinshotlar.
- **Isbot:** unit (qidiruv so'rovi, sana), baza testi (qidiruv RLS), Playwright (bosh sahifa, qidiruv, vazifa bajarish/ko'chirish), skrinshotlar.
- **Keyin:** ish boshqaruvchi, direktor va admin ekranlari shu dizaynga bosqichma-bosqich o'tkaziladi.

### S11 — Vazifalar va "keyingi qadam yo'q"
- **AC:** AC-36, AC-39.
- **Vazifalar:** yozish oynasidagi "Vazifa" tab; faol vazifa chizig'i (Bajarildi, Ko'chirish); qizil ogohlantirish; "Vazifalarim" sahifasi (bugun / kechikkan / keyingi).
- **Isbot:** Playwright: vazifa bajarilgach lid qizil bo'ladi, yangi vazifa qo'shilgach qizil yo'qoladi. **→ G2 darvozasi** (Muzaffar test muhitida to'liq oqimni o'zi bosib chiqadi).

### S12 — Ichki chat, @belgilash, bildirishnomalar
- **AC:** AC-50, AC-51, AC-52, AC-53.
- **Vazifalar:** `post_message()` (mentions → notifications; mas'ulga avtomatik); kanallar `lead:{id}`, `user:{id}`; qo'ng'iroqcha paneli (ui.md 6.4); ovoz; "o'qildi".
- **Isbot:** pgTAP (bildirishnoma kimga yaratiladi), Playwright ikki seansda.

### S13 — Rahbar paneli: ko'rsatkichlar, Diqqat, o'tkazish
- **AC:** AC-23, AC-24, AC-29, AC-39, AC-46.
- **Vazifalar:** `batch_stats`, `operator_stats_today/month` view'lari; operator kartochkalari; "Diqqat" ro'yxati; `reassign_leads(lead_ids[], to_operator, reason)`; "Operator ketdi"; Cron: kunlik `escalate_overdue_callbacks()`.
- **Isbot:** pgTAP: view raqamlari qo'lda hisoblangan namunaga teng; Playwright.

### S14 — Barcha lidlar, sozlamalar, eksport, admin MFA
- **AC:** AC-60, AC-61, AC-62, AC-63.
- **Vazifalar:** `/lidlar` filtr + qidiruv + "Jami"; `/sozlamalar`: xonalar, xodimlar, manbalar (URL + token bir marta), mahsulot narxlari, rad sabablari, jadval; eksport (CSV, admin, AAL2); `audit_log`.
- **Isbot:** pgTAP (admin bo'lmaganga yopiq), Playwright.

### S15 — Kunlik hisobot
- **AC:** AC-70.
- **Vazifalar:** `daily_metrics` view (M1–M7), `/hisobot` (kun, xona, operator kesimi), formulalar uchun pgTAP (soxta ma'lumot bilan kutilgan qiymat).
- **Isbot:** test natijalari; skrinshot. **→ G3 darvozasi.**

### S16 — Pilotga tayyorgarlik
- **AC:** AC-81, AC-95.
- **Vazifalar:**
  1. Yuklama sinovi: `scripts/load/` (k6 yoki Node skript) — 5000 ariza/sutka tezligi va 100 000 lidli seed, **Airnet VPS'ning o'zida** (4 CPU / 6 GB, D-35); natija `docs/load-test.md`.
  2. Xavfsizlik ko'rigi: `security-reviewer` agent + Supabase advisors; topilganlarni tuzatish.
  3. Zaxira: Airnet serverida kunlik `pg_dump` + WAL arxivi, nusxa boshqa joyda (O'zbekistonda); tiklash sinovi `docs/runbook.md`da.
  4. `docs/runbook.md`: webhook'ni eski ERP'ga qaytarish, Sentry ogohlantirishi, kim kimga qo'ng'iroq qiladi.
  5. Operator uchun 1 sahifalik qo'llanma `docs/operator-qollanma.md`.
  6. Airnet serverida prod o'rnatish: self-hosted Supabase (Docker Compose), Next.js konteyneri, domen va HTTPS, muhit o'zgaruvchilari, migratsiyalarni qo'llash, ro'yxatdan o'tishni o'chirish, admin MFA. Claude qo'llanma va checklist beradi, Muzaffar (Airnet bilan) bajaradi.
  7. Ko'chirish sinovi: bo'sh Airnet bazasiga hamma migratsiyalar + soxta seed, keyin e2e testlar shu serverga qarshi.
- **Isbot:** hisobotlar va checklist. **→ G4: pilot boshlanadi.**

## 3. Progress

| Bo'lak | Holat | PR | Sana | Izoh |
|---|---|---|---|---|
| S00 | ◐ | #2, #3 | 2026-11-30 | Prototip: Next 16, Tailwind, Vitest, Playwright, CI, Dockerfile, Sentry |
| S01 | ◐ | #2 | 2026-11-29 | Prototip: jadvallar, RLS, view, demo seed, 40 ta baza testi |
| S02 | ◐ | #2 | 2026-11-29 | Prototip: telefon+parol, /parol, xodim yaratish (D-36). MFA yo‘q |
| S03 | ◐ | #2 | 2026-11-29 | Prototip: webhook, token, idempotentlik, eski mijoz |
| S04 | ◐ | #2 | 2026-11-29 | Prototip: /lid/yangi (dublikat tekshiruvi), /xonasiz |
| S05 | ◐ | #2 | 2026-11-29 | Prototip: taqsimlash, partiya, 8 s yangilanish |
| S06 | ◐ | #2 | 2026-11-29 | Prototip: navbat, kanban (sudrash), ro‘yxat |
| S07 | ◐ | #2 | 2026-11-29 | Prototip: kartochka, qo‘ng‘iroq, lenta, qulf, ‹ › |
| S08 | ◐ | #2 | 2026-11-29 | Prototip: etap chizig‘i, qayta qo‘ng‘iroq oynasi, jadval + smena |
| S09 | ◐ | #2 | 2026-11-29 | Prototip: savat (3 narx + qo‘lda), buyurtma tekshiruvi |
| S10 | ◐ | #2 | 2026-11-29 | Prototip: yo‘qotildi, qayta ochish |
| S11 | ◐ | #2 | 2026-11-29 | Prototip: vazifalar, qizil qoida, /vazifalar |
| S12 | ◐ | #2 | 2026-11-29 | Prototip: chat, @belgilash, bildirishnomalar + ovoz |
| S13 | ◐ | #2 | 2026-11-29 | Prototip: operator kartochkalari, Diqqat, o‘tkazish, Operator ketdi |
| S14 | ◐ | #2, #3 | 2026-11-30 | Prototip: /lidlar, sozlamalar, CSV eksport + audit, admin 2 bosqichli kirish |
| S15 | ◐ | #2 | 2026-11-29 | Prototip: /hisobot M1–M7 |
| S16 | ◐ | #3 | 2026-11-30 | Yuklama sinovi (PGlite, docs/load-test.md), runbook, operator qo‘llanmasi, Sentry, admin MFA. Airnet’da qayta sinov va o‘rnatish — Muzaffar |
| S17 | ◐ | #2 | 2026-11-29 | Prototip: buyurtmani tasdiqlash/qaytarish |
| S19 | ◐ | — | 2026-11-30 | Qurildi: /hisobot/analitika (bog‘lanish tezligi ish vaqtida, voronka, yo‘qotish sabablari), tayyor filtrlar, tarix filtri va qidiruv, doimiy izoh, guruhlangan bildirishnomalar. 100k lidda analitika < 0,25 s |
| S20 | ◐ | — | 2026-11-30 | Qurildi: /import (CSV, XLSX, Facebook forma CSV; ko‘rib chiqish → import; takror qator yaratilmaydi), webhook bilan bitta yozish yo‘li (`app_private.ingest_into`). Bog‘liqliksiz XLSX o‘quvchi |
| S21 | ◐ | — | 2026-11-30 | Qurildi: sozlamalarda oylik reja, operator sahifasida “Mening rejam” va reyting, “Keldim”, rahbar panelida kelish/kechikish va reja, hisobotda oylik kechikishlar |
| S22 | ◐ | — | 2026-11-30 | Qurildi: sozlamalarda qo‘ng‘iroq skripti va kartochkada panel, etapni 30 soniyada qaytarish (kartochka va kanban), /yoqotilganlar hovuzi (sabab va davr filtri, operatorga qayta berish) |
| S23 | ◐ | — | 2026-11-30 | Qurildi: “Tungi” dizayn (Onest, siyoh-ko‘k, oltin summa), yozuvli yig‘iladigan menyu + foydalanuvchi menyusi, Ctrl+K qidiruv (oxirgi 4 raqam ham), operator bosh sahifasi (Keyingi lid + qo‘ng‘iroq, reja, reyting, bugungi vazifalar), Vazifalarim (bo‘limlar, Bajarildi/Ko‘chirish, hafta), o‘zbekcha sana tanlagich. 1440/1280 da surilish yo‘q |
| S18 | ◐ | — | 2026-11-30 | Qurildi: qidiruv + filtr (etap, manba, teg, sana), saqlangan filtrlar (10 ta), ‹ › filtr bo‘yicha, kanban summasi va etap vaqti, teglar (sozlamalar + kartochka). 52 baza, 46 unit, 18 e2e test. Muzaffar demoda ko‘radi |

Holat belgilari: ☐ boshlanmagan · ◐ jarayonda · ☑ tugadi (PR birlashtirildi).

2026-11-29: to‘liq MVP prototipi bitta PR bilan qurildi (D-36). Har bo‘lak ☑ bo‘lishi uchun Muzaffar uni Vercel demoda o‘zi bosib ko‘radi (G1–G3 darvozalari) va topilgan farqlar tuzatiladi.
