---
name: slice
description: docs/loyiha.md dagi bitta bo'lakni (masalan B1.3) boshidan oxirigacha quradi - reja, avval test, kod, mustaqil tekshiruv, PR va merge. Foydalanish - /slice B1.3
disable-model-invocation: true
---

# Bo'lakni qurish: $ARGUMENTS

Siz AJR CRM'ning `$ARGUMENTS` bo'lagini qurasiz. Foydalanuvchi (Muzaffar) dasturchi emas: unga har qadamni o'zbek tilida, oddiy so'zlar bilan qisqa ayting.

## 0. Tayyorgarlik
1. `docs/loyiha.md` dan `$ARGUMENTS` qatorini va u turgan bo'limni toping (`grep -n`), faqat shu bo'limni o'qing: qoida, qarorlar, holat. `docs/archive/v1/` ni o'qimang.
2. Bo'lak topilmasa, allaqachon bajarilgan (✅ / ☑) bo'lsa yoki undan oldingi kerakli bo'lak tugamagan bo'lsa — to'xtab ayting.
3. Bo'lakni bloklaydigan ochiq savol bo'lsa — AskUserQuestion bilan so'rang va javobni sanasi bilan shu bo'limga yozing.
4. Ochiq PR'larni ko'ring: shu bo'lak boshqa PR'da qilinayotgan bo'lsa, takrorlamang — ayting.
5. Yangi tarmoqni eng so'nggi `main`dan oching.

## 1. Reja (plan mode'da)
Qisqa reja tuzing:
- qaysi fayllar yaratiladi yoki o'zgaradi;
- qaysi migratsiya/funksiya kerak;
- har qoida uchun qaysi test (`tests/db`, `src/**/*.test.ts`, `tests/e2e`);
- xavflar.

Rejani Muzaffarga 5–8 qatorda oddiy tilda ko'rsating va tasdiq oling. Reja `docs/loyiha.md`dan chetga chiqsa — buni ochiq ayting.

## 2. Avval test (TDD)
- Har qoida uchun avval yiqiladigan test yozing: baza qoidalari va ruxsatlar — `tests/db` (Vitest + PGlite), sof funksiyalar — kod yonidagi `*.test.ts`, foydalanuvchi oqimi — `tests/e2e` (Playwright).
- Testni ishga tushiring va **qizil** ekanini ko'rsating (buyruq + natija).
- Baza o'zgarishi bo'lsa, `db-change` skill qoidalariga amal qiling.

## 3. Kod
- Testlarni yashil qilish uchun kerakli minimal kodni yozing. CLAUDE.md qoidalari amal qiladi.
- Har mantiqiy qadamdan keyin tegishli testni ishga tushiring.
- Oxirida: `npm run check`, keyin `npm run build && npm run test:e2e`.
- Ekran o'zgargan bo'lsa, `impeccable` skill bo'yicha ishlang va uni brauzerda ko'ring: 1366×768, 1920×1080 va telefon (375 px), tungi va kunduzgi rejimda.

## 4. Mustaqil tekshiruv
- `/code-review` — har doim.
- Yangi subagent — o'zgarishni `docs/loyiha.md`dagi `$ARGUMENTS` qoidasi bilan solishtirsin: har talab bajarilganmi, testi bormi (uslubga izoh kerak emas).
- `security-reviewer` — migratsiya, funksiya, ruxsat, auth, webhook, eksport yoki maxfiy ma'lumot o'zgargan bo'lsa.

Faqat to'g'rilik va xavfsizlikka ta'sir qiladigan topilmalarni tuzating; qolganini Muzaffarga ayting. Tuzatgandan keyin 3-banddagi tekshiruvlarni qayta ishga tushiring.

## 5. Topshirish
1. `docs/loyiha.md` da bo'lak holatini ✅ va sana bilan yangilang (shu PR ichida).
2. Commit(lar): Conventional Commits, bo'lak ID bilan. Push qiling va PR oching. PR tavsifida: nima o'zgardi, bazaga ta'siri, testlar natijasi, qo'lda tekshirish uchun 3–5 qadam.
3. CI yashil bo'lsa — `main`ga squash-merge (CLAUDE.md qoidasi), keyin deploy holatini tekshiring. CI qizil bo'lsa merge qilmang.
4. Muzaffarga yakuniy xabar (o'zbek tilida):
   - nima qilindi — 2–3 gap;
   - isbot — ishlatilgan buyruqlar va natijasi (testlar soni, deploy holati);
   - "O'zingiz tekshiring" — bosiladigan qadamlar ro'yxati;
   - ochiq qolgan savollar.

Hech qachon testlar yiqilgan holda "tayyor" demang. Bir muammoda ikki marta muvaffaqiyatsiz urinish bo'lsa, to'xtab, Muzaffarga vaziyatni tushuntiring va variantlar taklif qiling.
