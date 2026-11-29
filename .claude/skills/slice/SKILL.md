---
name: slice
description: docs/plan.md dagi bitta bo'lakni (masalan S08) boshidan oxirigacha quradi - reja, avval test, kod, mustaqil tekshiruv, commit va PR. Foydalanish - /slice S08
disable-model-invocation: true
---

# Bo'lakni qurish: $ARGUMENTS

Siz AJR CRM'ning `$ARGUMENTS` bo'lagini qurasiz. Foydalanuvchi (Muzaffar) dasturchi emas: unga har qadamni o'zbek tilida, oddiy so'zlar bilan qisqa ayting.

## 0. Tayyorgarlik
1. `docs/plan.md` dan `$ARGUMENTS` bo'limini o'qing: maqsad, AC ro'yxati, vazifalar, isbot.
2. Faqat shu AC'larga tegishli `docs/spec.md` bo'limlarini va kerak bo'lsa `docs/ui.md` qismini o'qing (butun faylni emas).
3. `docs/decisions.md` dan shu bo'lakka tegishli taxminlarni (A..) va ochiq savollarni (Q-..) tekshiring. Bo'lakni bloklaydigan savol bo'lsa — AskUserQuestion bilan so'rang va javobni `docs/decisions.md`ga yozing.
4. Oldingi bo'laklar tugaganini tekshiring (`docs/plan.md` progress jadvali). Tugamagan bo'lsa, to'xtab ayting.
5. `git switch main && git pull`, so'ng `git switch -c slice/$ARGUMENTS-<qisqa-nom>`. Progress jadvalida bo'lakni ◐ qiling.

## 1. Reja (plan mode'da)
Qisqa reja tuzing:
- qaysi fayllar yaratiladi yoki o'zgaradi;
- qaysi migratsiya/funksiya kerak;
- har AC uchun qaysi test (pgTAP / Vitest / Playwright);
- xavflar.

Rejani Muzaffarga 5–8 qatorda oddiy tilda ko'rsating va tasdiq oling. Reja spec'dan chetga chiqsa — buni ochiq ayting.

## 2. Avval test (TDD)
- Har AC uchun avval yiqiladigan test yozing. Baza qoidalari — pgTAP, sof funksiyalar — Vitest, foydalanuvchi oqimi — Playwright.
- Testni ishga tushiring va **qizil** ekanini ko'rsating (buyruq + natija).
- Baza o'zgarishi bo'lsa, `/db-change` skill qoidalariga amal qiling.

## 3. Kod
- Testlarni yashil qilish uchun kerakli minimal kodni yozing. CLAUDE.md qoidalari amal qiladi.
- Har mantiqiy qadamdan keyin tegishli testni ishga tushiring.
- Oxirida: `npm run check` va (UI bo'lsa) shu bo'lakning `npm run test:e2e` testi.

## 4. Mustaqil tekshiruv (subagentlar)
Parallel ishga tushiring:
- `spec-reviewer` — har doim, bo'lak ID'si bilan;
- `security-reviewer` — migratsiya, funksiya, auth, webhook yoki maxfiy ma'lumot o'zgargan bo'lsa;
- `ui-verifier` — ekran o'zgargan bo'lsa (avval `npm run dev` ishga tushirilgan bo'lsin).

Faqat to'g'rilik va AC'ga ta'sir qiladigan topilmalarni tuzating; qolganini `docs/decisions.md` "Keyinga" qismiga yozing. Tuzatgandan keyin `npm run check` ni qayta ishga tushiring.

## 5. Topshirish
1. `docs/plan.md` progress jadvalini yangilang (◐ qoldiring; ☑ faqat PR birlashtirilgach).
2. Commit(lar): Conventional Commits, AC ID bilan.
3. `git push -u origin <tarmoq>` va `gh pr create`. PR tavsifida: bajarilgan AC'lar, testlar, skrinshotlar yo'li, Muzaffar qo'lda tekshirishi kerak bo'lgan 3–5 qadam.
4. Muzaffarga yakuniy xabar (o'zbek tilida):
   - nima qilindi — 2–3 gap;
   - isbot — ishlatilgan buyruqlar va natijasi (testlar soni, hammasi o'tdi);
   - "O'zingiz tekshiring" — preview havolasida bosiladigan qadamlar ro'yxati;
   - ochiq qolgan savollar.

Hech qachon testlar yiqilgan holda "tayyor" demang. Bir muammoda ikki marta muvaffaqiyatsiz urinish bo'lsa, to'xtab, Muzaffarga vaziyatni tushuntiring va variantlar taklif qiling.
