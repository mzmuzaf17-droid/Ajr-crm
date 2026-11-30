# AJR CRM

AJR Sedana (COD, kuniga 1000+ lid) uchun lid va operator ishini boshqaradigan CRM. MVP: bitta pilot xona, lid kelgandan "Buyurtma chiqarildi" va ish boshqaruvchi tasdig'igacha.
Hujjatlar: `docs/intent.md` (nima uchun, **tegilmaydi**) · `docs/spec.md` (nima, AC-xx) · `docs/plan.md` (bo'laklar S00–S16, progress) · `docs/ui.md` (dizayn) · `docs/decisions.md` (qarorlar, taxminlar).

## Stack
Next.js 16 (App Router, TS strict, `src/proxy.ts`) · Postgres (biznes qoidalari SQL funksiyalarida, RLS, view) · o'z sessiyamiz: bcrypt + imzolangan cookie (D-36) · Tailwind 4 · zod · Vitest (unit + PGlite baza testlari) · Playwright · Vercel (faqat sinov/demo).
Baza: `DATABASE_URL` bo'lsa haqiqiy Postgres (Supabase Cloud — sinov, Airnet — prod); bo'lmasa ichki PGlite + soxta demo ma'lumot.
Prod: O'zbekistonda Airnet VPS — Postgres + Next.js `standalone` (Docker, `docker-compose.example.yml`). Tizim kelajakda eski ERP'ni to'liq almashtiradi (D-33, D-34).

## Buyruqlar
- `npm run dev` · `npm run check` (lint + typecheck + unit + db testlar) · `npm run build && npm run test:e2e`
- `npm run test:db` — migratsiyalar + biznes qoidalari + RLS (PGlite, Docker kerak emas) · `npm run db:migrate` — `DATABASE_URL`ga qo'llash
- Yangi migratsiya: `supabase/migrations/<YYYYMMDDHHMMSS>_<nom>.sql` (yangi fayl; qo'llanganini tahrirlama)
- Bitta test: `npx vitest run src/lib/phone.test.ts` · `npx vitest run --project db -t "AC-33"` · `npx playwright test tests/e2e/flows.spec.ts`

## Ish tartibi
- Har ish `docs/plan.md`dagi bitta bo'lak doirasida. Yangi bo'lak — `/slice Sxx`. Bo'lakdan tashqari narsa kerak bo'lsa, to'xtab so'ra.
- TDD: avval AC uchun yiqiladigan test, keyin kod. Test yiqilsa — sababini topib **kodni** tuzat; testni faqat test o'zi xato bo'lsa o'zgartir va buni ayt.
- "Tayyor" demasdan oldin isbot ko'rsat: ishlatgan buyruq va natijasi, skrinshot yo'li.
- Kontekst to'lsa: bo'lak orasida `/clear`. Compaction'da saqlansin: joriy bo'lak ID, o'zgargan fayllar ro'yxati, test buyruqlari.

## Qat'iy qoidalar
- IMPORTANT: biznes qoidalari (etap, biriktirish, dublikat, ariza) faqat Postgres funksiyalarida, bitta tranzaksiyada. Ekran ularni chetlab jadvalni o'zgartirmaydi.
- Har yangi jadvalda RLS + policy + pgTAP testi. Har yangi funksiyadan keyin `revoke execute ... from public, anon`. `security definer` faqat zarur bo'lsa, `set search_path = ''` va ichida `auth.uid()`/rol tekshiruvi bilan.
- Qo'llangan migratsiyani tahrirlama — yangi migratsiya yoz.
- Kalitlar: `DATABASE_URL`, `SESSION_SECRET`, `CRON_SECRET` faqat serverda (hech qachon `NEXT_PUBLIC_`). Foydalanuvchi nomidan so'rov — faqat `asUser()`/`db(me, …)` orqali (RLS); `asService()` faqat webhook, login va jobs uchun. `.env*` fayllarni o'qima va yozma (`.env.example` bundan mustasno).
- Telefon: ro'yxatlar `customers.phone_masked`dan; to'liq raqam faqat `get_full_phone(lead_id)` orqali (ustun bazada yopiq). Formadagi javoblar (sog'liq) `lead_private` jadvalida, eksportga va log'larga tushmaydi.
- Ekrandagi har raqam bitta `view`dan olinadi; "Jami" butun filtr bo'yicha, sahifa bo'yicha emas.
- Kod self-hosted muhitda ishlashi shart: faqat Vercel yoki Supabase Cloud'da bor xususiyatlarni ishlatma (Vercel Cron/KV/Blob/Edge Config/Firewall, Supabase Edge Functions). Rejalashtirilgan ishlar — `pg_cron`.
- Production bazaga hech narsa qo'llama: `supabase db push`, `supabase link` — faqat Muzaffar qo'lda.
- Haqiqiy mijoz ma'lumoti repoga, seed'ga, testga tushmaydi — faqat soxta.

## Konvensiyalar
- Kod, fayl, funksiya, commit — ingliz tilida. UI matnlari — o'zbek (lotin), `docs/ui.md` lug'atidan. Foydalanuvchiga javob — o'zbek tilida, oddiy so'zlar bilan (u dasturchi emas).
- Commit: Conventional Commits, AC ID bilan: `feat(leads): callback requires due time (AC-33)`.
- Tarmoq: `slice/S08-callback`. Bir bo'lak — bir PR (`gh pr create`).
- Vaqt: `Asia/Tashkent`; pul `bigint` so'mda; telefon E.164 `+998XXXXXXXXX`.
- Next 16: `middleware.ts` emas, `proxy.ts`. Supabase SSR rasmiy qo'llanmasiga amal qil.

## Muhit
- Muzaffar Windows'da ishlaydi. Skriptlar cross-platform bo'lsin (Node skript, `rm -rf` emas).
- Supabase MCP — faqat dev loyiha, read_only. Playwright MCP va next-devtools MCP ulangan.
- Subagentlar: `spec-reviewer`, `security-reviewer`, `ui-verifier` (`.claude/agents/`).
