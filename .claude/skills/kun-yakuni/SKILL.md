---
name: kun-yakuni
description: Ish sessiyasini yakunlaydi - bo'laklar holati, qarorlar va ochiq savollarni docs/loyiha.md ga yozadi, Muzaffar uchun qisqa hisobot va keyingi qadamni beradi. Foydalanish - /kun-yakuni
disable-model-invocation: true
---

# Sessiyani yakunlash

1. `git status`, `git log --oneline -10` va ochiq PR'lar (CI holati bilan) orqali bugungi ishni aniqlang.
2. `docs/loyiha.md` da bugun tegilgan bo'laklar holatini yangilang:
   - merge qilingan — ✅ va sana;
   - jarayondagi — ◐ va qisqa izoh.
3. Bugun qabul qilingan qarorlarni sanasi bilan tegishli bo'limga yozing. Har kuni amal qiladigan qoida bo'lsa, `CLAUDE.md`ga ham bitta qator qo'shishni taklif qiling.
4. Yangi ochiq savollarni tegishli bo'limga yozing; javob berilganini yoping.
5. Commit qilinmagan o'zgarish qolsa, Muzaffarga ayting (o'zingiz majburan commit qilmang).
6. Muzaffarga o'zbek tilida qisqa hisobot bering:
   - **Bugun:** nima qilindi (3–5 band);
   - **Isbot:** testlar holati (oxirgi `npm run check` natijasi) va deploy holati;
   - **Kutib turgan PR'lar:** qaysi biri tayyor-u, hali merge qilinmagan va nega;
   - **Sizdan kerak:** u qo'lda qilishi yoki javob berishi kerak bo'lgan narsalar (masalan, Vercel sozlamasi, savollar);
   - **Ertaga:** keyingi bo'lak va undan oldin nima tayyor bo'lishi kerak.
7. Oxirida: "Keyingi ishni yangi sessiyada, toza holda boshlang".
