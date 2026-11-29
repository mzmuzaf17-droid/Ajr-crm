---
name: kun-yakuni
description: Ish sessiyasini yakunlaydi - progress, qarorlar va ochiq savollarni hujjatlarga yozadi, Muzaffar uchun qisqa hisobot va keyingi qadamni beradi. Foydalanish - /kun-yakuni
disable-model-invocation: true
---

# Sessiyani yakunlash

1. `git status` va `git log --oneline -10` bilan bugungi ishni aniqlang.
2. `docs/plan.md` progress jadvalini yangilang:
   - PR birlashtirilgan bo'lak — ☑ va sana;
   - jarayondagi — ◐ va qisqa izoh.
3. Bugun qabul qilingan qarorlarni `docs/decisions.md`ga `D-xx` formatida yozing. Muzaffar tasdiqlagan taxminlarni "Tasdiqlandi (sana)" qiling.
4. Yangi ochiq savollarni `Q-xx` qilib qo'shing.
5. Commit qilinmagan o'zgarish qolsa, Muzaffarga ayting (o'zingiz majburan commit qilmang).
6. Muzaffarga o'zbek tilida qisqa hisobot bering:
   - **Bugun:** nima qilindi (3–5 band);
   - **Isbot:** testlar holati (oxirgi `npm run check` natijasi);
   - **Sizdan kerak:** u qo'lda qilishi yoki javob berishi kerak bo'lgan narsalar (masalan, `supabase db push`, Vercel env, savollar);
   - **Ertaga:** keyingi bo'lak va undan oldin nima tayyor bo'lishi kerak.
7. Oxirida: "Keyingi sessiyani `/clear` bilan, toza holda boshlang".
