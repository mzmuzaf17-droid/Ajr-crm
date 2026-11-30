# ui.md — Dizayn tizimi va ekranlar tafsiloti

> Manba: "B" variant maketi (Claude canvas, Muzaffar akkauntida). Claude Code canvasni ocha olmaydi, shuning uchun:
> 1) shu hujjat — asosiy manba; 2) `docs/design/` papkasidagi skrinshotlar (Muzaffar qo'yadi, `BOSHLASH.md` 3-qadam) — vizual namuna.
> Skrinshot bilan matn farq qilsa, **matn ustun**.

## 1. Asosiy tamoyillar

1. Operator ekrani — ish haqida, pul haqida emas. Birinchi ko'rinadigan narsa: "keyingi kimga qo'ng'iroq qilaman".
2. Har bir ochiq lidda keyingi qadam bor. Yo'q bo'lsa — qizil.
3. Lid kartochkasi: chapda ~20% mijoz, o'ngda ~80% ish (etap, chat, tarix, vazifa).
4. Bitta til (o'zbek lotin), bitta raqam bitta joyda hisoblanadi.
5. Telefon raqami ro'yxatlarda yashirin.

## 2. Texnik asos

- **shadcn/ui** (Radix asosida) + **Tailwind CSS**. Ikonalar: **lucide-react**. Shrift: **Inter** (`next/font`).
- Mavzu: `next-themes` (light / dark / system). Ranglar CSS o'zgaruvchilari orqali, shadcn temasiga mos.
- Toast: `sonner`. Jadval: TanStack Table (server tomonda sahifalash). Formalar: react-hook-form + zod.
- Ishlatiladigan shadcn komponentlari: Button, Input, Textarea, Select, Checkbox, Tabs, Dialog, Sheet, Popover, DropdownMenu, Command, Calendar, Tooltip, Badge, Avatar, ScrollArea, Skeleton, Table, Separator.

## 3. Ranglar (tokenlar)

> **D-39 (2026-11-30):** standart mavzu — "Tungi" (qorong'i): `--background` #0B1020 (+ radial nur: chap-tepa #1D2557, o'ng-past #0E2E3C), `--card` #131A31, `--muted` #1A2240, `--border` #263055, `--foreground` #E9ECF8, `--muted-foreground` #98A1C4, `--primary` #7B6CFF (hover #8E81FF, strong #B9B0FF, soft 16% shaffof), `--money` #F2B84B (faqat pul summalari). Shrift — Onest. Pastdagi jadvaldagi "Yorug'" ustuni o'zgarmaydi; "Qorong'i" ustuni o'rniga yuqoridagi qiymatlar.

| Token | Yorug' | Qorong'i | Qayerda |
|---|---|---|---|
| `--background` | #F5F3FF | #120E1F | Sahifa foni |
| `--card` | #FFFFFF | #1C1533 | Kartochkalar |
| `--muted` | #FAF9FF | #221A3D | Yumshoq fon (input, panel) |
| `--border` | #E7E3F5 | #2E2550 | Chegaralar |
| `--foreground` | #1E1B2E | #EDE9FE | Asosiy matn |
| `--muted-foreground` | #625D75 | #B9AEE0 | Ikkinchi darajali matn |
| `--primary` | #6D4AFF | #8B6CFF | Asosiy tugma, faol tab |
| `--primary-strong` | #4423D8 | #C4B5FD | Havola, ajratilgan matn |
| `--sidebar` | #1C1533 | #0B0814 | Chap 64px panel |
| `--destructive` | #B91C1C | #F87171 | Xavfli amal |

Etap ranglari (nuqta / fon / matn):

| Etap | Nuqta | Fon | Matn |
|---|---|---|---|
| Yangi | #2563EB | #DBEAFE | #1E40AF |
| Ko'tarmadi | #64748B | #F1F5F9 | #334155 |
| Qayta qo'ng'iroq | #D97706 | #FEF3C7 | #92400E |
| Buyurtma chiqarildi | #16A34A | #DCFCE7 | #166534 |
| Yo'qotildi | #DC2626 | #FEE2E2 | #991B1B |

Kontrast: matn va fon kamida 4.5:1. Qorong'i mavzuda etap fonlari 20% shaffoflikda.

## 4. Tipografiya va o'lchamlar

- Asosiy matn 14px / 1.45. Kichik yozuv 12px. Sarlavhalar: 18px (sahifa), 15px (blok).
- Burchaklar: kartochka 20px, tugma va input 10–12px, chip 999px.
- Oraliqlar 4/8px ritmda. Tugma va bosiladigan joy balandligi ≥ 40px (asosiy amallar 44–48px).

## 5. Ilova qobig'i

> **D-39:** chap panel endi yozuvli (232px, yig'ilganda 72px), sahifa ustida suzuvchi yumaloq panel. Guruhlar: "Ish" (Bosh sahifa, Mijozlarim, Vazifalarim), keyin "+ Yangi lid" tugmasi; boshqa rollarda "Boshqaruv" (Xona, Barcha lidlar, Yo'qotilganlar, Import), "O'sish" (Hisobot, Analitika), "Sozlamalar". Pastda foydalanuvchi bloki (avatar, ism, rol · xona) — bosilsa menyu: Parolni o'zgartirish, Tungi/Yorug' mavzu, Chiqish. Tepa panel: chapda qidiruv "Lid yoki telefon qidirish" + `Ctrl K`, o'ngda "Ishdaman" va qo'ng'iroqcha.

- **Chap panel** 64px, to'q (`--sidebar`): logotip "AJR", ikonali havolalar — Mijozlarim, Vazifalarim; ish boshqaruvchi uchun Xona; Barcha lidlar; Hisobot; admin uchun Sozlamalar. Har ikonada `aria-label` va tooltip.
- **Tepa panel** (lid kartochkasida): "← Mijozlarim", `‹ 3 / 46 ›`, "Keyingi: Aziz Karimov · qayta qo'ng'iroq 15:00", qidiruv (ism yoki telefon), qo'ng'iroqcha (o'qilmaganlar soni qizil doirada), o'z avatari va holati ("Ishdaman" yashil).
- < 768px: chap panel pastga gorizontal menyuga aylanadi; jadvallar gorizontal aylantiriladi.

## 6. Ekranlar

### 6.1 Kirish (`/kirish`)
Telefon (maska `+998 __ ___ __ __`) va parol. Xatoda: "Telefon yoki parol noto'g'ri". Standart parol, "ro'yxatdan o'tish" yo'q.

### 6.1a Bosh sahifa (`/`, operator — D-39, AC-150)
- Davomat qatori (bugun kelish belgilanmagan bo'lsa): "Bugun kelish belgilanmagan · smena 09:00 da" + "Keldim".
- Chapda (2/3) **"Keyingi lid"** — ekrandagi eng katta blok: sabab (rangli kichik yozuv), ism 28px, yashirin telefon · mahsulot, "Qo'ng'iroq qilish" (asosiy, 48px) va "Kartochkani ochish"; pastida "Navbatda yana N ta · Navbatni ochish". Navbat bo'sh bo'lsa: "Hozircha navbat bo'sh. Ish boshqaruvchi lid biriktirganda shu yerda paydo bo'ladi."
- O'ngda (1/3): "Mening rejam" va "Reyting · shu oy".
- Pastda: "Bugungi vazifalar" ro'yxati (kechikkan qizil yozuv bilan, keyin bugungilar), har qatorda vaqt, turi, mijoz, "Bajarildi", "Ko'chirish". Eng pastda ko'rsatkichlar qatori: bugungi urinishlar, faol lidlar, tasdiq kutayotgan, bugun tasdiqlangan summa (oltin).

### 6.2 Mijozlarim (`/mijozlar`)
- Tepada: sarlavha "Mijozlarim", almashtirgich **Navbat | Kanban | Ro'yxat**, "Ishdaman / Kun yopildi" tugmasi, bugungi 3 raqam (qo'ng'iroq urinishlari, buyurtmalar soni, buyurtma summasi).
- **Navbat:** katta "Keyingi lid" kartochkasi (ism, yashirin telefon, mahsulot, sabab: "Qayta qo'ng'iroq vaqti keldi · 14:30" yoki "Yangi · 12 daqiqa kutyapti", "Ochish" tugmasi), ostida navbat ro'yxati.
- **Kanban:** 5 ustun, sarlavhada soni. Kartochka: avatar bosh harflari, ism, `+998 90 *** 45 67`, mahsulot tegi (rangli), keyingi qadam ("bugun 14:30"), qizil hoshiya agar `is_red`. Kartochka bosilsa lid ochiladi. Boshqa ustunga sudrash mumkin: tashlanganda tegishli oyna ochiladi (Qayta qo'ng'iroq, Buyurtma, Yo'qotildi), bekor qilinsa kartochka joyiga qaytadi; "Buyurtma chiqarildi" ustunidan sudrab bo'lmaydi (D-29). "Buyurtma chiqarildi" kartochkasida chip: "Tasdiq kutilmoqda" yoki "Tasdiqlandi".
- **Ro'yxat:** ustunlar — Mijoz, Telefon (yashirin), Etap, Keyingi qadam, Mahsulot, Manba, Keldi. Kechikkan qator qizil fonda. Pastda "Jami: N" (butun filtr bo'yicha).
- **Qidiruv va filtr (S18):** Kanban va Ro'yxat ustida bitta qator: qidiruv maydoni ("Ism yoki telefon"), Etap, Manba, Teg, Sana (dan–gacha) tanlovlari, "Tozalash". O'ngda "Saqlangan filtrlar ▾" (ro'yxat, "Joriy filtrni saqlash", har biri yonida o'chirish belgisi).
- **Kanban ustuni (S18):** sarlavha "Qayta qo'ng'iroq · 12" va ostida kichik kulrang summa "4 350 000 so'm". Kartochka pastida etapda turgan vaqt ("2 kun") va teglar (rangli kichik chiplar, ko'pi bilan 3 ta + "+N").
- **Teglar (S18):** lid kartochkasida ism ostida teglar va "+ Teg" tugmasi (ro'yxatdan tanlash, belgi bilan olib tashlash).
- Bo'sh holat: "Hozircha sizga biriktirilgan lid yo'q. Ish boshqaruvchi biriktirganda shu yerda paydo bo'ladi."

### 6.3 Lid kartochkasi (`/lid/[id]`)
Grid: `grid-template-columns: minmax(260px, 320px) 1fr`, oraliq 16px; < 1024px da ustunlar ustma-ust.

**Chap ustun**
1. To'q kartochka (`--sidebar` fon): 52px avatar (bosh harflar), ism (18px), telefon, "Mas'ul: Dilnoza Yusupova", **"Qo'ng'iroq qilish"** (48px, to'liq kenglik, `--primary`, ikonka telefon, `href="callto:+998..."`), "2 ta qo'ng'iroq · oxirgisi bugun 10:04".
2. Ma'lumotlar kartochkasi (`dl`): Viloyat, tuman · Ko'cha, uy (bo'sh bo'lsa to'q sariq "Kiritilmagan") · Mo'ljal · Manba · Formadagi javob · Lid keldi · Buyurtma raqami · Oldingi murojaatlar. Har maydon bosilganda joyida tahrirlanadi.
3. **Buyurtma (savat)** kartochkasi: sarlavha + "+ Mahsulot". Har qator: nomi, narx turi tanlagichi (Lid narxi · Standart · Baza narxi · Qo'lda), `250 000 so'm × 2`, `−` `2` `+`, qator summasi. "Qo'lda" tanlansa narx maydoni ochiladi; eng past narxdan kam bo'lsa maydon ostida qizil "Eng past narx: 225 000 so'm". Asl narx ko'rsatilmaydi. Pastda chiziqcha, "Jami" (20px qalin), "2 xil mahsulot · 3 dona". Bo'sh: "Hali mahsulot tanlanmagan."

**Mahsulot oynasi** (Dialog, 640px): sarlavha "Mahsulot qo'shish", izoh "bir nechtasini birdaniga tanlash mumkin", qidiruv, 3 ustunli plitkalar (rangli belgi, nomi, uch narx: Lid / Standart / Baza; "+ Tanlash" → `−  N dona  +` va narx turi tugmalari `Lid · Standart · Baza · Qo'lda` — oldindan tanlangan tur yo'q; tanlangan plitka binafsha hoshiya). Pastda: "Tanlandi: 3 xil · 4 dona" va summa, "Bekor qilish", **"Savatga qo'shish"** (narx turi tanlanmagan mahsulot bo'lsa o'chiq, izoh: "Har bir mahsulot uchun narx turini tanlang").

**O'ng qism**
1. Bo'limlar (tablar): **Chat** · Qo'ng'iroqlar · Vazifalar · N.
2. **Etap chizig'i** (balandligi 52px, `clip-path` bilan strelka shakli, 2px oraliq):
   - O'tgan etap: fon #EDE9FE, matn #4423D8. Joriy: `--primary` fon, oq matn (Buyurtma joriy bo'lsa #15803D). Tanlanayotgan (oyna ochiq): #DDD6FE. Keyingi: #F1F0F7. Lid yo'qotilgan bo'lsa hammasi kulrang.
   - Har segmentda 2 qator: nomi (13px qalin) va izoh (11.5px): Yangi — "29-noy 17:20"; Ko'tarmadi — "hozir · 1 urinish"; Qayta qo'ng'iroq — "bugun 14:30" yoki "vaqt so'raladi"; Buyurtma — savat summasi.
   - O'ngda **"Yo'qotildi ▾"** (oq fon, qizil hoshiya; yopilgan bo'lsa qizil fon "Yo'qotildi · Rad etdi").
   - Buyurtma chiqarilgan lidda chiziq ostida holat: "Tasdiq kutilmoqda" (to'q sariq chip) yoki "Tasdiqlandi · Kamola, 14:20" (yashil). Ish boshqaruvchida "Tasdiqlash" (yashil) va "Qaytarish" tugmalari; Qaytarish oynasi: sabab (majburiy) + Qayta qo'ng'iroq oynasidagi kabi kun va soat, **"Operatorga qaytarish"**. Tasdiqlangan lidda operator va ish boshqaruvchi uchun barcha o'zgartirish tugmalari o'chiq.
   - < 768px: chiziq o'rniga bitta tugma "● Ko'tarmadi · 1 kun ▾", bosilsa hamma etaplar ro'yxati.
3. **Qayta qo'ng'iroq oynasi** (chiziq ostida, sariq #FFFBEB fon, #FDE68A hoshiya):
   - Sarlavha "Qachon qayta qo'ng'iroq qilasiz?" + "Vaqtsiz o'tkazib bo'lmaydi: shu vaqtga vazifa o'zi qo'yiladi".
   - Tezkor: "30 daqiqadan keyin · 12:45", "1 soatdan keyin · 13:15" (+ MVP'dan keyin: "Xulosa bo'yicha · bugun 14:30").
   - Kun: Bugun / Ertaga / Indinga (sana ostida), "Boshqa sana" (kalendar).
   - Soat: operator smenasidagi soatlar (1-smena 09:00 … 17:00, 2-smena 15:00 … 20:00) tugmalari, har birida "N ta" (operatorning shu soatdagi ochiq vazifalari). ≥5 — qizil, 0 — yashil, tanlangan — `--primary`. Smenadan tashqari soat ko'rsatilmaydi.
   - Izoh maydoni, "Tanlandi: Ertaga, 10:00", "Bekor qilish", **"Qayta qo'ng'iroqqa o'tkazish"**.
4. **Buyurtma oynasi** (yashil #F0FDF4 fon, #86EFAC hoshiya):
   - "Buyurtmaga o'tkazish" + holat: "2 ta ma'lumot yetishmayapti — shu yerda to'ldiring" (to'q sariq) yoki "Hammasi to'liq" (yashil).
   - 2 ustunli tekshiruv: ✓ Ism · ✓ Telefon · ✓ Viloyat, tuman · ✓ Savat (qisqa tarkib + summa) · input "Ko'cha, uy, mo'ljal" · input "ORD raqami (eski ERP'dan)". Yetishmagan input hoshiyasi to'q sariq; bosilgandan keyin ham bo'sh bo'lsa qizil.
   - "Hammasi to'liq bo'lsa, bu oyna chiqmaydi: lid darhol o'tadi." · "Bekor qilish" · **"Saqlash va o'tkazish"** (#15803D).
5. **Yo'qotildi menyusi**: "Lidni yopish" sarlavhasi; Rad etdi ("sabab tanlanadi"), Bog'lanib bo'lmadi ("barcha urinishlar tugadi"), Spam yoki noto'g'ri raqam ("odam ariza qoldirmagan"), Dublikat ("bu raqam boshqa kartada bor, o'shanga qo'shiladi"). Yo'qotilgan lidda ajratgich va "Qayta ochish" ("Ko'tarmadi etapiga qaytadi").
   - **Rad etdi oynasi** (qizil #FEF2F2): sabab chiplari (sozlamalardagi ro'yxat), "Boshqa" tanlansa matn maydoni (majburiy), "Bekor qilish", **"Yo'qotildi deb yopish"** (#B91C1C).
6. **Qo'ng'iroq bloki (joy)**: kulrang yumshoq kartochka, "Qo'ng'iroq yozuvlari va qisqa xulosa telefoniya ulangandan keyin shu yerda ko'rinadi." Kelajakda: pleer, kayfiyat/e'tiroz chiplari, baho, "Qisqa xulosa" va "Shu bo'yicha vazifa qo'shish".
7. **Lenta** (nuqtali fon): sana ajratgichi ("Bugun"); tizim yozuvi — markazda kulrang chip ("17:40 · Qo'ng'iroq urinishi · Ko'tarmadi"); o'z xabarim — o'ngda `--primary` pufak; boshqalarniki — chapda 32px avatar + oq pufak, tepasida "**Kamola Nazarova** · operator · 11:42"; `@ism` binafsha fon bilan; xabar ostida "Dilnozaga bildirishnoma ketdi · o'qildi".
8. **Pastki qism:**
   - Faol vazifa chizig'i (sariq): soat ikonkasi, "**Vazifa:** Qayta qo'ng'iroq · bugun 14:30 · Mas'ul: Dilnoza", "Ko'chirish", **"Bajarildi"**.
   - Yoki qizil: "**Keyingi qadam yo'q.** Vazifa qo'shilmasa, lid kanbanda qizil bo'ladi." + "Vazifa qo'shish".
   - Yozish oynasi: almashtirgich **Chat | Vazifa**. Chat: "Hamkasblarga yozing… @ bilan belgilang", `@` tugmasi (ro'yxatdan xodim tanlash), "Yuborish" (Ctrl+Enter). Ostida izoh: "Mas'ul operator bu chatdagi har bir yangi xabardan bildirishnoma oladi." Vazifa: Turi (Qayta qo'ng'iroq / Eslatma / Buyurtmani tekshirish), Qachon (30 daqiqadan keyin / Bugun / Ertaga), Soat, Mas'ul, Izoh, **"Vazifani qo'shish"**.

### 6.4 Bildirishnomalar paneli
Popover 420px: "Bildirishnomalar", "Hammasi o'qildi"; tablar "Hammasi · N", "Meni belgilashgan · N", "Vazifalar · N"; har qator: avatar/ikonka, "**Kamola Nazarova** sizni belgiladi", lid nomi · vaqt, xabar parchasi, o'qilmagan nuqta. Pastda: "Yangi xabar kelganda ekran burchagida chiqadi va ovoz beradi."

### 6.5 Rahbar paneli (`/xona`)
- Tepada: xona nomi, "1 lid xarajati: 25 000 so'm · O'zgartirish", 5 ta KPI plitka.
- Chapda (≈40%): **Taqsimlanmagan lidlar** — checkbox, ism, yashirin telefon, manba, "kutyapti 12 daq" (30+ daq — qizil), "Eski mijoz" chipi (bosilsa: "3 ta oldingi lid · oxirgisi 12-noyabr · Dilnoza · Rad etdi: Qimmat"); pastda operator tanlash (faqat ishda bo'lganlar) va **"N ta lidni biriktirish"**.
- O'ngda: operator kartochkalari (2 ustunli grid): ism + holat nuqtasi, "Faol: 23", "Summa: bugun 2 280 000 · oy 31 400 000 so'm", "Buyurtma: bugun 8 · oy 112", "Tasdiq kutmoqda: 2", **Oxirgi partiya**: "12 lid · 10:30", progress (yopilgan/ochiq), "Buyurtma: 3 (25%)", "Summa: 2 280 000 so'm", "Xarajat: 300 000 so'm".
- **Tasdiq kutayotgan buyurtmalar** (taqsimlanmaganlar ostida): operator, mijoz, savat qisqa tarkibi, summa, ORD, kutish vaqti; "Tasdiqlash", "Qaytarish", "Ochish".
- Pastda: **Diqqat talab qiladi** ro'yxati (sabab chipi bilan: "3 kun kechikdi", "Keyingi qadam yo'q", "45 daq kutyapti") va har birida "O'tkazish".

## 7. Formatlash

| Narsa | Ko'rinish |
|---|---|
| Telefon (yashirin) | `+998 90 *** 45 67` |
| Telefon (to'liq) | `+998 90 123 45 67` |
| Pul | `760 000 so'm` |
| Sana | `29-noyabr, 17:20`; bugun/ertaga/kecha uchun `bugun 14:30` |
| Davomiylik | `12 daq`, `2 soat`, `3 kun` |
| Foiz | `21%` (butun son) |

Oy nomlari: yanvar, fevral, mart, aprel, may, iyun, iyul, avgust, sentabr, oktabr, noyabr, dekabr.

## 8. Matnlar lug'ati

| Kod | Ekranda |
|---|---|
| stage.new | Yangi |
| stage.no_answer | Ko'tarmadi |
| stage.callback | Qayta qo'ng'iroq |
| stage.ordered | Buyurtma chiqarildi |
| stage.lost | Yo'qotildi |
| lost.refused | Rad etdi |
| lost.unreachable | Bog'lanib bo'lmadi |
| lost.spam | Spam yoki noto'g'ri raqam |
| lost.duplicate | Dublikat |
| work.working | Ishdaman |
| work.day_closed | Kun yopildi |
| task.callback / retry / reminder / check_order | Qayta qo'ng'iroq / Qayta urinish / Eslatma / Buyurtmani tekshirish |
| order.pending / confirmed | Tasdiq kutilmoqda / Tasdiqlandi |
| price.lead / standard / base / manual | Lid narxi / Standart / Baza narxi / Qo'lda |
| shift.morning / evening | 1-smena (09:00–18:00) / 2-smena (15:00–21:00) |
| customer.returning | Eski mijoz |

Xato xabarlari (namuna): "Kartochka yangilandi, qayta yuklang" · "Avval kun va soatni tanlang" · "Sababni tanlang" · "Kamida bitta qo'ng'iroq urinishi kerak" · "Bu xodim hozir ishda emas" · "Internet bilan aloqa yo'q, qayta urinib ko'ring" · "Narx eng past narxdan kam bo'lishi mumkin emas" · "Qaytarish sababini yozing" · "Tasdiqlangan buyurtmani o'zgartirib bo'lmaydi".

## 9. Holatlar

Har ekran uchun: yuklanmoqda (Skeleton, 300ms dan uzoq bo'lsa), bo'sh holat (tushuntirish + keyingi qadam), xato (o'zbekcha matn + "Qayta urinish"), ruxsat yo'q ("Bu sahifa sizga yopiq").

## 10. Kirish imkoniyati

Tugmalar haqiqiy `<button>`/`<a>`; ikonali tugmalarda `aria-label`; fokus halqasi ko'rinadi; Escape oynani yopadi; etap chizig'i `role="group"` va joriy segmentda `aria-current="step"`; rang yolg'iz ma'no tashimaydi (qizil holatda matn ham bor).
