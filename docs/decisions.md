# decisions.md — Qarorlar, taxminlar va ochiq savollar

> Claude Code: yangi qaror qabul qilinganda yoki taxmin tasdiqlanganda shu faylni yangilang (`/kun-yakuni` buni eslatadi).
> Taxmin tasdiqlansa: holatni "Tasdiqlandi" qiling va sanani yozing. Rad etilsa: spec.md'dagi tegishli joyni ham yangilang.

## 1. Qabul qilingan qarorlar (2026-11-29 gacha)

| ID | Qaror | Manba |
|---|---|---|
| D-01 | MVP: bitta pilot xona, lid kelgandan "Buyurtma chiqarildi"gacha; qolgani eski ERP'da | Muzaffar |
| D-02 | Taqsimlash qo'lda, ish boshqaruvchi qiladi; 5–6 xona, har birida o'z operatorlari | Muzaffar |
| D-03 | Har bir manba bitta xonaga bog'lanadi (reklama xona bo'yicha yoqiladi) | Muzaffar |
| D-04 | Lid boshqa operatorga avtomatik o'tmaydi | Muzaffar |
| D-05 | Qayta qo'ng'iroq 3 kun kechiksa, ish boshqaruvchiga signal | Muzaffar |
| D-06 | Bir telefon 7 kun ichida qayta kelsa — eski kartochkaga qo'shiladi | Muzaffar |
| D-07 | Rad sabablari: 9 ta + "Boshqa" (matn majburiy), admin o'zgartiradi | Muzaffar |
| D-08 | Operator holati faqat "Ishdaman / Kun yopildi" (tanaffus yo'q) | Muzaffar |
| D-09 | Yorug' va qorong'i mavzu | Muzaffar |
| D-10 | Mahsulotlar: AJR Qora Sedana, AJR MEN, AJR Women, AJR Kids, Estet, Omega; tayyor to'plamlar yo'q, faqat mahsulot + son | Muzaffar |
| D-11 | Telefoniya: MicroSIP, `callto:` havola; to'liq integratsiya keyin | Muzaffar |
| D-12 | Lid manbalari: Tilda, FB/IG formalar, kiruvchi qo'ng'iroq, qo'lda kiritish | Muzaffar |
| D-13 | Dizayn: "B" variant (binafsha, to'q yon panel, chat pufakchalari) | Muzaffar |
| D-14 | Lid kartochkasi: chap ~20% ma'lumot, o'ng ~80% chat va tarix; tepada oldingi/keyingi lid | Muzaffar |
| D-15 | Chat faqat xodimlar orasida; @belgilash va mas'ulga avtomatik bildirishnoma; bildirishnomalar faqat CRM ichida | Muzaffar |
| D-16 | Natija tugmalari o'rniga: etap boshqaruvi + vazifalar | Muzaffar |
| D-17 | Etap boshqaruvi: voronka chizig'i + "Yo'qotildi" tugmasi (1 va 2-g'oya birlashmasi) | Muzaffar |
| D-18 | Qayta qo'ng'iroqqa o'tishda sana va vaqt majburiy | Muzaffar |
| D-19 | Buyurtmaga o'tishda ma'lumot to'liq bo'lsa darhol o'tadi, bo'lmasa shu yerda to'ldiriladi | Muzaffar |
| D-20 | Qo'ng'iroq xulosasi uchun ekranda joy qoldiriladi, integratsiya keyin | Muzaffar |
| D-21 | Rahbar panelida har operator: yuklama, natija, holat, oxirgi partiya (soni, vaqti, ochiq, %, summa) va 1 lid narxi bo'yicha xarajat | Muzaffar |
| D-22 | AI yordamchi (Gemini) — MVP'dan keyin; faqat pullik API, RLS bilan ishlaydigan oldindan yozilgan funksiyalar orqali | Reja |
| D-23 | Stack: Next.js 16 + Supabase + Vercel + GitHub; shadcn/ui; Vitest, pgTAP, Playwright | Reja |

## 2. Taxminlar (tasdiqlanmagan standart qarorlar)

| ID | Taxmin | Holat |
|---|---|---|
| A01 | Rad etdi, Bog'lanib bo'lmadi, Spam, Dublikat — kanbanda bitta "Yo'qotildi" ustuni, turi kartochkada | Kutilmoqda |
| A02 | Buyurtma uchun majburiy: ism, telefon, viloyat, tuman, ko'cha/uy, savat ≥1, ORD (`^ORD-\d{3,}$`); mo'ljal ixtiyoriy | Kutilmoqda |
| A03 | Ko'tarmadi jadvali: 15 daq → 1 soat → 3 soat → ertasi 10:00 → har kuni 10:00; 5 kundan keyin avtomatik "Bog'lanib bo'lmadi" | Kutilmoqda |
| A04 | Narxni faqat admin belgilaydi; operator narx va chegirmani o'zgartira olmaydi | Kutilmoqda |
| A05 | To'liq telefon: operator (o'z lidi), ish boshqaruvchi (o'z xonasi), admin; direktor ko'rmaydi | Kutilmoqda |
| A06 | "Qayta ochish": operator (o'z lidi) va ish boshqaruvchi; Ko'tarmadi etapiga, 15 daqiqaga urinish vazifasi | Kutilmoqda |
| A07 | Direktor — hamma xonani faqat o'qiydi; sozlamalar faqat adminda | Kutilmoqda |
| A08 | Ish soatlari 09:00–20:00 (Toshkent); jadval vaqtlari shu oraliqqa suriladi | Kutilmoqda |
| A09 | Bir vaqtda tahrirlash: yumshoq qulf (2 daq) + `version` | Kutilmoqda |
| A10 | Partiya = bitta "biriktirish" bosilishi (1 ta lid bo'lsa ham) | Kutilmoqda |
| A11 | 7 kun ichida takroriy ariza: lid yo'qotilgan bo'lsa — qayta ochiladi (Yangi, o'sha operatorda); buyurtma bo'lgan bo'lsa — faqat bildirishnoma | Kutilmoqda |
| A12 | "Gaplashilgan" = etapi Qayta qo'ng'iroq, Buyurtma yoki Rad etdi bo'lgan lid; tasdiq % = buyurtma / gaplashilgan | Kutilmoqda |
| A13 | Spam va Bog'lanib bo'lmadi uchun kamida 1 qo'ng'iroq urinishi majburiy | Kutilmoqda |
| A14 | Qo'ng'iroq urinishi = "Qo'ng'iroq qilish" tugmasi bosilishi (MicroSIP haqiqiy qo'ng'iroqni bildirmaydi) | Kutilmoqda |
| A15 | "Kun yopildi" operatorga yangi lid biriktirilmaydi; o'zidagi lidlar o'zida qoladi | Kutilmoqda |
| A16 | Mahsulot narxlari maketdagi namuna; haqiqiy narxlar admin tomonidan kiritiladi | Kutilmoqda |
| A17 | Sog'liq javoblari eksportga va kelajakdagi AI'ga yuborilmaydi | Kutilmoqda |
| A18 | Asosiy qurilma — kompyuter brauzeri (Chrome); rahbar paneli telefonda ham ishlaydi | Kutilmoqda |
| A19 | Bildirishnoma ovozi faqat tab ochiq bo'lganda; push yo'q | Kutilmoqda |
| A20 | Kanbanda faqat oxirgi 7 kunda yopilgan lidlar; eskilari ro'yxatda filtr bilan | Kutilmoqda |
| A21 | Kanbanda kartochkani sudrab etap o'zgartirilmaydi (faqat kartochka ichidan) | Kutilmoqda |
| A22 | Qo'ng'iroq xulosasi bloki MVP'da bo'sh holat matni bilan turadi | Kutilmoqda |

## 3. Ochiq savollar

| ID | Savol | Kim javob beradi | Bloklaydi |
|---|---|---|---|
| Q-01 | Supabase serveri qaysi davlatda bo'ladi va mijozdan rozilik matni qanday? (shaxsiy ma'lumotlar qonuni) | Kompaniya yuristi | Pilot (S16) |
| Q-02 | IP-telefoniya provayderi kim, API'si bormi? (o'tkazib yuborilgan qo'ng'iroq → lid, yozuvlar) | Muzaffar | Keyingi bosqich |
| Q-03 | Mahsulotlarning haqiqiy narxlari | Muzaffar | S09 (seed) |
| Q-04 | Har mahsulotning 1 donasi necha kunga yetadi | Muzaffar | Keyingi bosqich |
| Q-05 | Eski ERP'dagi ORD raqamining aniq formati | Muzaffar | S09 |
| Q-06 | intent.md'ni kim tasdiqlaydi; byudjet va muddat | Direktor | S00 dan oldin |
| Q-07 | Tumanlar ro'yxati manbasi (oldingi `crm-system` loyihasidagi ro'yxatni ishlatsa bo'ladimi) | Muzaffar | S01 |
| Q-08 | Pilot uchun qaysi xona | Direktor + Muzaffar | S16 |
| Q-09 | A01–A22 taxminlarini tasdiqlash | Muzaffar | Tegishli bo'lak |

## 4. Yangi qaror yozish formati

```
### D-24 · 2026-12-03 · <qisqa nom>
Kontekst: nima uchun qaror kerak bo'ldi.
Qaror: nima tanlandi.
Muqobillar: nimalar ko'rib chiqildi va nega tanlanmadi.
Ta'sir: qaysi fayllar/AC o'zgaradi.
```
