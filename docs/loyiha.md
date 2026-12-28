# AJR CRM → ERP — Loyiha (v2)

> Holat: **QORALAMA, tasdiq kutilmoqda** · Sana: 2026-11-30
> Bu yagona asosiy hujjat. Eski hujjatlar (v1) `docs/archive/v1/` da — faqat tarix uchun. Eski kodning asosi (login, baza ulanishi, testlar) qoladi; ekran va jadvallar shu hujjat bo'yicha qayta yoziladi.

## 1. Nima quramiz

BAD (biologik faol qo'shimchalar) sotuv markazi uchun tizim. Ikki qavat:

1. **CRM (hozir)** — lid kelgandan "Buyurtma tasdiqlandi"gacha. Boshlanishi: **1 ta operator**.
2. **ERP (keyin, CRM ustiga)** — buyurtma, ombor, yetkazish/kuryer, pul, oylik, ko'p operator va rahbar.

CRM'ning bitta vazifasi: **operator har kuni kimga, qachon qo'ng'iroq qilishini aniq bilsin, hech bir lid yo'qolmasin, rahbar natijani raqamda ko'rsin.**

## 2. Rollar va kirish

| Rol | Kim | Nima qiladi |
|---|---|---|
| Operator | 1 kishi (hozir) | Lidlar, vazifalar, buyurtma tasdiqlash |
| Admin | Muzaffar | Foydalanuvchi, mahsulot, manba sozlash; hamma narsani ko'radi |

- Kirish: **login + parol** → to'g'ridan-to'g'ri **Dashboard**.
- Parol bazada xeshlangan (bcrypt), sessiya imzolangan cookie'da. 5 marta xato → 15 daqiqa blok.

## 3. Ekran tuzilishi

```
┌──────────────┬──────────────────────────────────────────────┐
│  AJR CRM     │  Sahifa sarlavhasi            [+ Yangi lid]  │
│              ├──────────────────────────────────────────────┤
│ ▣ Dashboard  │                                              │
│ ☰ Lidlar     │                                              │
│ ✓ Vazifalar  │              asosiy maydon                   │
│ ◔ Analitika  │                                              │
│ ✦ AI agent   │                                              │
│              │                                              │
│ ──────────   │                                              │
│ 👤 Operator  │                                              │
│ ⎋ Chiqish    │                                              │
└──────────────┴──────────────────────────────────────────────┘
```
Yon panelga keyin bo'limlar qo'shiladi (ERP: Buyurtmalar, Ombor, Yetkazish, Moliya, Sozlamalar).

> D8 (13-bo'lim): yon panel tepasida operator (bosilsa Profil), menyu guruhlari "Ish" va "O'sish", panel yig'iladi; har sahifa tepasida qidiruv, "+ Yangi lid", eksport, bildirishnoma, rejim.

## 4. Ekranlar

### 4.1 Dashboard — "bugun nima qilaman va oy qanday ketyapti"

```
┌ Bu oy ────────────────────────────────────────────────────────┐
│ Tasdiqlangan      Jarayonda       Bugungi vazifa   Konversiya │
│ 127 ta            43 ta           18 (3 kechikkan)   21%      │
│ 38 400 000 so'm   lid ochiq       ↗                lid→buyurtma│
└───────────────────────────────────────────────────────────────┘
┌ Bugun qilinadigan ishlar ───────────────┐ ┌ Yangi lidlar ─────┐
│ 🔴 09:30 Qayta qo'ng'iroq · Dilnoza · Q1 │ │ hali qo'ng'iroq   │
│ 🔴 10:00 Ko'tarmadi (2-urinish) · Aziz   │ │ qilinmagan: 6 ta  │
│ ⚪ 14:00 Qayta qo'ng'iroq · Malika       │ │ eng eskisi 12 daq │
│ ...                  [Hammasi →]         │ │ [Boshlash →]      │
└──────────────────────────────────────────┘ └───────────────────┘
┌ Oy davomida: kunlik tasdiqlangan buyurtmalar (ustunli grafik) ─┐
└────────────────────────────────────────────────────────────────┘
```
- Bulardan tashqari kartochka: **Mening oyligim (shu oy)** — hisoblangan oylik (formula 4.5 da) va keyingi 1 mln bonusgacha qancha qolgani.
- "Tasdiqlangan" = shu oy `Buyurtma tasdiqlandi`ga o'tgan lidlar (soni + summa).
- "Jarayonda" = yopilmagan barcha lidlar (Yangi, Ko'tarmadi, Bog'lanildi, O'ylab ko'radi).
- Ro'yxatda muddati o'tganlar tepada, qizil. Bosilsa — lid kartochkasi ochiladi.
- Har raqam bitta bazaviy ko'rinishdan (view) olinadi — Analitika bilan bir xil chiqadi.

### 4.2 Lidlar — Kanban / Ro'yxat

Tepada: `[Kanban | Ro'yxat]` almashtirgich · qidiruv (ism, telefonning oxirgi 4 raqami) · filtr: etap, manba, mahsulot, sana · "Jami: N ta" (butun filtr bo'yicha).

**Kanban** — ustunlar = etaplar (5-bo'lim). Kartochka: ism, mahsulot, manba, keyingi vazifa vaqti, urinishlar soni. Kartochkani sudrab boshqa ustunga qo'yish = etapni o'zgartirish; kerakli ma'lumot so'raladi (masalan "O'ylab ko'radi" → qayta qo'ng'iroq vaqti; "Tasdiqlandi" → buyurtma formasi; "Rad etdi" → sabab). Yopilgan ustunlar (Rad etdi, Noto'g'ri raqam) yig'ilgan, faqat oxirgi 7 kun.

**Ro'yxat** — jadval: Ism · Telefon (to'liq, qaror 2026-11-30) · Mahsulot · Manba · Etap · Keyingi vazifa · Kelgan vaqti. Saralash, sahifalash (50 tadan).

**Lid kartochkasi** (o'ng tomondan ochiladigan panel):
- Mijoz: ism, telefon (ko'rsatish tugmasi — har ochilish logga yoziladi), viloyat/manzil, eski mijozmi.
- Mahsulot va manba.
- Tez tugmalar: `Ko'tarmadi` · `Gaplashdik` · `Qayta qo'ng'iroq` · `Buyurtma` · `Rad etdi`.
- Izoh yozish; tarix (kim, qachon, nima qildi).
- Buyurtma formasi: mahsulot(lar), soni, jami summa (qo'lda yoziladi), manzil, yetkazish sanasi.

### 4.3 Vazifalar — navbat (U42; oldin 3 ustunli Kanban)

```
┌ Hammasi | Qo'ng'iroq | Boshqa ┐ ┌ Hozirgi vazifa ──────────────────┐
│ Kechikkan (qizil)             │ │ Ism, etap, qancha kechikkani      │
│ Bugun                         │ │ [ +998 … qo'ng'iroq ] [nusxalash] │
│ Keyingi kunlar                │ │ Mahsulot · Oxirgi izoh · Qo'ng'.  │
│                               │ │ Natija tugmalari                  │
└───────────────────────────────┘ └ Keyingi: … [Surish] [Keyingisi] ──┘
```
- Guruh **avtomatik** hisoblanadi: muddat < hozir → Kechikkan; bugun → Bugun; ertadan → Keyingi kunlar.
- Birinchi vazifa o'zi ochiq turadi. Natija saqlansa, keyingisi o'zi chiqadi: avval bugungacha bo'lganlar vaqt bo'yicha, keyin o'tkazib yuborilganlar, oxirida keyingi kunlar.
- Qo'ng'iroq vazifasi natija bilan tugaydi: `Ko'tarmadi` — bir bosishda, qolganlari o'z oynasini ochadi, sahifadan chiqilmaydi. `Bajarildi` — faqat boshqa vazifalarda.
- `Vaqtini surish` — yangi vaqt; `Keyingisi` — natijasiz keyingi mijozga o'tish.
- "Bugun qilindi N / M": M — bugun qilingani va bugungacha qilinishi kerak bo'lgani.
- Vazifa turlari: `Qo'ng'iroq qilish` (yangi lid), `Qayta qo'ng'iroq`, `Ko'tarmadi — qayta urinish`, `Boshqa` (qo'lda).
- Lidning etapi o'zgarsa, uning eski ochiq vazifasi avtomatik yopiladi.

### 4.4 Analitika — mijozdan buyurtmagacha

- Davr: Bugun · Hafta · Oy · O'zim tanlayman. Filtr: manba, mahsulot.
- **Voronka** (davrda kelgan lidlar bo'yicha): Lid keldi → Qo'ng'iroq qilindi → Bog'lanildi (gaplashdik) → Buyurtma tasdiqlandi. Har qadamda soni, umumiydan % va oldingi qadamdan %.
- Kesimlar: manba bo'yicha, mahsulot bo'yicha konversiya; rad etish sabablari; ko'tarmadi ulushi.
- Tezlik: lid kelgandan birinchi qo'ng'iroqqacha o'rtacha vaqt; buyurtmagacha o'rtacha kun.
- Kunlik trend: kelgan lid va tasdiqlangan buyurtma.
- ERP'dan keyin voronka davom etadi: Yuborildi → Yetkazildi (vykup) / Qaytdi.

### 4.5 Operator oyligi

Oylik = **shu oy tasdiqlangan buyurtmalar summasining 10 %** + **har to'liq 40 mln so'm uchun 1 mln so'm bonus**.

Misol: oyda 95 mln so'm → 9 500 000 + 2 × 1 000 000 = **11 500 000 so'm**.

Hisob SQL funksiyasida (foiz va bonus qadami sozlamada, keyin o'zgartirsa bo'ladi). Dashboard'da va Analitika'da bir xil raqam.

### 4.6 Mahsulotlar va narx qoidasi

Mahsulotlar (5 ta): **AJR Sedana Men**, **AJR Sedana Women**, **AJR Sedana Kids**, **AJR Sedana Omega** va alohida brend **Ocean Estet for Men**.

**Uch xil narx** (Muzaffar, 2026-12-26). 1 dona — mahsulotning o'z narxi (hozir hammasi 400 000), 2 donadan boshlab jami summa jadvaldan:

| Soni | Standard | Lead | Baza |
|---|---|---|---|
| 2 | 600 000 | 700 000 | 550 000 |
| 3 | 900 000 | 1 000 000 | 800 000 |
| 4 | 1 000 000 | 1 200 000 | 950 000 |
| 5 | 1 200 000 | 1 350 000 | 1 150 000 |
| 6 | 1 400 000 | 1 500 000 | 1 350 000 |
| 7+ (har biri) | 230 000 | 250 000 | 225 000 |

Hamma narxni Muzaffar tasdiqlagan (2026-12-26). Admin Sozlamalar → **Narxlar**'da istalgan paytda o'zgartiradi.

Qoidalar — 17-bo'lim, B2.3.

### 4.7 AI agent (keyingi bosqich, hozir faqat joyi)

Rejadagi imkoniyatlar (tartib bilan):
1. Ma'lumotga savol: "Bu hafta qaysi mahsulot yaxshi sotildi?" — faqat raqamlar, mijoz shaxsiy ma'lumoti AI'ga yuborilmaydi.
2. Lid uchun keyingi qadam va qo'ng'iroq skripti (mahsulot va e'tirozga qarab).
3. Kunlik xulosa: nima qilindi, nima kechikdi.

## 5. Lid etaplari

| # | Etap | Ma'nosi | Kirishda majburiy | Avtomatik vazifa |
|---|---|---|---|---|
| 1 | Yangi | Lid keldi, hali qo'ng'iroq yo'q | — | `Qo'ng'iroq qilish`, hozir |
| 2 | Ko'tarmadi | Telefon olinmadi | — | qayta urinish: +1 soat, +3 soat, ertaga 10:00. 5 urinishdan keyin taklif: "Yopish" |
| 3 | Gaplashdik | Bog'lanildi, maslahat berildi | izoh + keyingi qo'ng'iroq vaqti | `Qayta qo'ng'iroq`, tanlangan vaqtda |
| 4 | O'ylab ko'radi | Keyinroq qaror qiladi | qayta qo'ng'iroq vaqti | `Qayta qo'ng'iroq`, ko'rsatilgan vaqtda |
| 5 | ✅ Buyurtma tasdiqlandi | CRM yakuni | buyurtma formasi | — |
| ✕ | Rad etdi | | sabab (ro'yxatdan) + ixtiyoriy izoh; "Boshqa" tanlansa izoh majburiy | — |
| ✕ | Noto'g'ri raqam / Dubl | | — | — |

Qoidalar:
- Ochiq lid (1–4) **har doim bitta ochiq vazifaga ega**. Vazifasiz ochiq lid — xato, ekranda qizil.
- Bir telefon raqam = bitta mijoz. Yangi lid eski mijoz raqamidan kelsa — o'sha mijozga bog'lanadi, "eski mijoz" belgisi bilan.
- Zakaz bosqichidan qaytarish faqat Admin; zakaz kuryerda yoki Uspeshka bo'lsa, u ham qaytarmaydi (17, B1.4).

## 6. Lid qayerdan keladi

1. Qo'lda qo'shish (`+ Yangi lid`).
2. Webhook: sayt formasi, Facebook/Instagram lid formalari, Telegram bot — bitta umumiy kirish nuqtasi (`/api/inbound/<manba>`), har manbaga alohida kalit.
3. Excel'dan import (keyin).

## 7. Ma'lumotlar modeli (soddalashtirilgan)

| Jadval | Asosiy ustunlar |
|---|---|
| `users` | login, parol xeshi, ism, rol (operator/admin), faol |
| `customers` | ism, telefon (E.164), viloyat, manzil, birinchi kelgan sana |
| `products` | nom, bir dona narxi (so'm), faol |
| `sources` | nom, webhook kaliti |
| `leads` | customer, product, source, etap, urinishlar soni, rad sababi, kelgan vaqt, birinchi qo'ng'iroq vaqti |
| `tasks` | lead, tur, muddat (vaqt), bajarildi vaqti, kim |
| `orders` | lead, jami summa, chegirma, manzil, yetkazish sanasi, holat (ERP'da kengayadi) |
| `order_items` | order, product, soni, narx |
| `lead_events` | lead, kim, nima (etap o'zgardi, izoh, telefon ochildi), vaqt |

Biznes qoidalari (etap o'tishi, avtomatik vazifa, dubl) — Postgres funksiyalarida, bitta tranzaksiyada. Raqamlar — view'lardan.

Funksiya qatorlarni shu tartibda qulflaydi: mijoz → lid → vazifa. Aks holda bitta mijoz bilan bir paytda ishlagan ikki kishidan biriga xato chiqadi (deadlock). Vazifa tomoni 2026-12-25 da tuzatildi: `20261226040000_task_lock_order.sql`, tekshirish — `scripts/race-task-locks.mjs`. Anketa va kontakt tomoni (`save_customer_profile`, `save_illness`, `save_script_answer`, `save_contact`) 2026-12-26 da tuzatildi: `20261227010000_customer_lock_order.sql`. Endi kartani o'zgartiradigan funksiya `lead_for_change()` bilan boshlanadi, u avval mijozni, keyin lidni oladi. Telefoniya (`log_call`) ham shu tartibda; operator va telefoniya bir vaqtda "Ko'tarmadi" qo'ysa, urinish bir marta sanaladi. Haqiqiy Postgres'da tekshirish — o'sha skript.

## 8. Texnik asos

Next.js (App Router, TypeScript) · Postgres · Tailwind · Vitest + Playwright. Prod — O'zbekistondagi server (Docker). Sinov — Vercel + bulutli Postgres, faqat soxta ma'lumot. Vaqt `Asia/Tashkent`, pul so'mda.

## 9. Bosqichlar

### CRM (1 operator)
| # | Bo'lak | Natija | Holat |
|---|---|---|---|
| C1 | Asos: login, yon panel, bo'sh sahifalar | Kirib, bo'limlar orasida yurish | ☑ |
| C2 | Baza: jadvallar, etap funksiyalari, soxta ma'lumot | Testlar bilan qoidalar ishlaydi | ☑ |
| C3 | Lidlar: Ro'yxat + lid kartochkasi + yangi lid | Lidni ochib, etapini o'zgartirish | ☑ |
| C4 | Lidlar: Kanban (sudrash) | Kanban ↔ Ro'yxat | ☑ |
| C5 | Vazifalar: 3 ustunli Kanban | Bugungi ishlar boshqariladi | ☑ |
| C6 | Dashboard | Oy raqamlari + bugungi ishlar | ☑ |
| C7 | Analitika: voronka va kesimlar | Mijozdan buyurtmagacha ko'rinadi | ☑ |
| C8 | Webhook orqali lid qabul qilish | Lidlar avtomatik keladi | ☑ |
| C9 | Prod'ga chiqarish (server, zaxira nusxa) | Operator haqiqiy ishda | ◐ tayyor, serverga qo'yish kutilmoqda |

### ERP (CRM ustiga)
E1 Ko'p operator + rahbar paneli va lid taqsimlash · E2 Buyurtmalar bo'limi (holatlar: yuborildi, yetkazildi, qaytdi) — 17-bo‘lim B1 · E3 Ombor va mahsulot qoldig'i · E4 Yetkazish/kuryer · E5 Moliya va operator oyligi/bonus · E6 AI agent · E7 Telefoniya integratsiyasi.

## 10. Ochiq savollar

- ~~Q1~~ Javob (2026-11-30): oy raqamlari **va** operator oyligi Dashboard'da ko'rinadi.
- ~~Q2~~ Javob: qo'lda, sayt formasi, Facebook/Instagram, Telegram bot — hammasi.
- ~~Q6~~ Javob: summaning 10 % + har 40 mln uchun 1 mln bonus (4.5).
- ~~Q4~~ Javob: qimmat, ishonmadi, kerak emas, boshqa joydan oldi, Boshqa + izoh maydoni.
- ~~Q5~~ Javob: +1 soat, +3 soat, ertaga 10:00; 5 urinishdan keyin yopish taklifi — tasdiqlandi.
- ~~Q3~~ Javob: 5 ta mahsulot (4.6). Narx — 4.6 jadvalidan (B2.3).
- ~~Q7~~ Javob (2026-12-26): uch xil narx jadvali (4.6, B2.3).
- Keyinga qoldirildi: oylik qaysi summadan — tasdiqlangan yoki to'langan (Q8). Hozircha: tasdiqlangan summadan.

## 11. v2.1 — kelishilgan o'zgarishlar (2026-11-30, hali qurilmagan)

1. **Dashboard — reja so'mda.** ROP (ish boshqaruvchi) har operatorga oylik reja qo'yadi (masalan 30 mln). Kunlik kerakli summa = qolgan reja ÷ qolgan ish kunlari; ROP sozlamasida ish kunlari va hisob usuli. Bloklar: "Mening rejam" (bajarilish, bugun kerak, qolgan kun, konversiya), Mijozlar, Lidlar (bu oy +N), Yangi lidlar (bugun), Bugungi eslatmalar ro'yxati.
2. **Etaplar:** Yangi lead · Ko'tarmadi · Maslahatlashadi · Qayta aloqa · Most zakaz (deyarli zakaz, sanasi keyinroq — masalan pensiyadan keyin) · Zakaz · Atkaz · Spam. "Gaplashdik" olib tashlanadi.
3. **Xonalar va ROP:** 6–7 xona, 100+ operator. Har xona faqat o'z ma'lumotini ko'radi; ROP — xona boshlig'i. Hozir 1 operator, lekin baza xonalarga tayyor qilinadi.
4. **Telefon** hamma joyda to'liq ko'rinadi, bir bosishda nusxalanadi (nusxalash tarixga yoziladi).
5. **Dizayn:** to'q ko'k (tungi) asosiy, bitta tugma bilan och rangga o'tadi.
6. **Buyurtma summasi** qo'lda yoziladi (mahsulotlar + soni + jami).
7. **Mijoz anketasi (BAD):** kim uchun, yoshi/jinsi, asosiy muammo, qachondan beri, oldin nima ichgan, surunkali kasallik, homiladorlik/emizish, allergiya — maxfiy jadvalda.
8. **Lidlar sahifasi** SalesGO uslubida (rangli ustunlar, avatar, filtr, sabablar, tanlash, Ctrl+K qidiruv); **mijoz kartasi** alohida to'liq sahifa — variant tanlanadi (`docs/design/kartochka/`).

### v2.1 holati
- ☑ **D1 — Mijoz kartasi (B2)**: alohida sahifa `/lid/[id]`, 8 etap, etap tanlash raqam tagida, to'liq raqam + nusxalash (tarixga yoziladi), mas'ul operator, BAD anketasi, bitta xronologik oqim (o'zgarishlar kulrang, yozishmalar xabar ko'rinishida, o'zingizniki ko'k), izohni pinlash, vazifa qatori, to'q ko'k dizayn (tugma bilan och rangga).
- ☐ AI xulosa va qo'ng'iroq yozuvlari — telefoniya ulanganda (E6, E7); kartada joyi tayyor, hozir ko'rsatilmaydi.
- ☐ Dashboard: reja so'mda (ROP qo'yadi), xonalar va ROP roli, Lidlar sahifasining SalesGO uslubidagi tepa paneli — keyingi bo'laklar.

## 12. v2.2 — kelishilgan reja (2026-12-01)

| # | Bo'lak | Qisqacha | Holat |
|---|---|---|---|
| D2 | Xonalar, ROP, reja | Xona (6–7 ta), ROP roli; har xona faqat o'zinikini ko'radi; ROP lidlarni qo'lda bo'ladi (xonada 1 operator bo'lsa — avtomatik unga). Oylik reja so'mda, ROP qo'yadi; kunlik kerak = qolgan reja ÷ qolgan ish kunlari; dam olish kunlarini ROP belgilaydi (standart — yakshanba). Dashboard: "Mening rejam", Mijozlar, Lidlar (bu oy +N), Yangi lidlar (bugun), Bugungi eslatmalar | ✅ |
| D3 | "Keyingi lid" | Bitta tugma: kechikkan vazifa → eng eski yangi lid → bugungi vazifa | ❌ bekor (D8) |
| D4 | Lidlar tepa paneli | Filtr oynasi, Sabablar, Tanlash (bir nechta lidni ROP operatorga beradi / yopadi), Ctrl+K qidiruv | ✅ |
| D5 | Eng yaxshi qo'ng'iroq vaqti | Analitika: soat va hafta kuni bo'yicha ko'tarish va sotish foizi | ✅ |
| D6 | Excel import/eksport | Oddiy shablon: Ism, Telefon, Mahsulot, Viloyat, Manzil, Sana, Etap; eksport — filtr bo'yicha (anketa javoblarisiz) | ✅ |
| D7 | Telefoniya (MicroSIP + SIP server) | Kartadan bir bosishda qo'ng'iroq (`sip:`), operatorning ichki raqami; SIP serverdan qo'ng'iroq natijasi webhook'i: avtomatik "Ko'tarmadi", davomiylik, yozuv havolasi | ✅ |
| D8 | Yon panel, tepa qator, Profil, Reyting | Quyida (13-bo'lim) | ✅ |

## 13. D8 — kelishilgan reja (2026-12-01)

1. **"Keyingi lid" olib tashlanadi** (D3 bekor): yon paneldagi va kartadagi tugma, `/keyingi` sahifasi, `next_lead()` funksiyasi. Kartadagi `‹ 1 / 3 ›` (ro'yxat bo'yicha o'tish) qoladi. Dashboard'dagi "Qo'ng'iroqni boshlash" → Lidlar, "Yangi lead" filtri.
2. **Yon panel (SalesGO uslubi):** tepada operator (avatar, ism-familiya, rol) — bosilsa Profil; menyu guruhlari "Ish" (Dashboard, Lidlar, Vazifalar) va "O'sish" (Analitika, AI agent); ROP/admin uchun Xona, Sozlamalar; panelni yig'ish tugmasi (faqat ikonkalar). Pastki bo'lim (rejim, parol, chiqish) olib tashlanadi — Profilga ko'chadi.
3. **Tepa qator** (har sahifada): qidiruv maydoni (Ctrl K), "+ Yangi lid", Excel eksport (ROP/admin), bildirishnoma (kechikkan vazifalar + javob kutayotgan yangi lidlar), kunduzgi/tungi rejim, ichki raqam belgisi.
4. **Profil `/profil`:** asosiy ma'lumot (ism, login, rol, xona va ROP, ichki raqam, qachondan beri), shu oy natijam (reja, zakazlar, summa, konversiya) va oyligim, reytingdagi o'rnim, mahsulotlar va narx jadvali, parolni almashtirish, rejim, chiqish.
5. **Reyting:** Dashboard'da "Umumiy | Reyting" tablari; reytingda "Bugun | Shu oy". Faqat xona ichida (MVP — 1 xona; xonalar o'rtasidagi reyting keyin). O'rin — tasdiqlangan zakazlar soni bo'yicha (bugun yoki shu oy), teng bo'lsa summa katta oldinda. Ustunlar: o'rin, ism, zakazlar soni, summa, (oyda) reja %. **Oylik reytingda ko'rsatilmaydi.** Hisob Postgres funksiyasida; operator faqat o'z xonasini ko'radi.

Kirmaydi: davomat, kengaytirilgan BAD ma'lumotnomasi, xonalar o'rtasidagi reyting.

## 14. UI/UX yaxshilash (2026-12-01) — ✅

U1 telefon (375 px): hech bir sahifa yonga surilmaydi · U2 har sahifada yuklanish skeleti · U3 tozalash: ro'yxat qidiruvi "Ro'yxatdan qidirish", "Demo" — tepa qatorda belgi, bo'sh anketa — "—" va bitta eslatma, kechikkan ustun — faqat qizil chiziq · U4 Analitika jadvallari · U5 Sozlamalar: bitta "Saqlash" (bitta tranzaksiya), summalar `40 000 000`; kirishda parolni ko'rsatish.

## 15. UX tuzatish (2026-12-02) — ✅

U6 Kanban sudrash: sichqoncha va telefon (bosib turib surish), chetga yaqinlashganda doska o'zi suriladi, kartochka darhol yangi ustunga o'tadi (xato bo'lsa qaytadi), "Ko'tarmadi"dan boshqa etaplar ma'lumotni shu yerda, oynada so'raydi; mumkin bo'lmagan ustun xira, sababi yoziladi · U7 Kanban va kartadagi matnlar kesilmaydi (ism, mahsulot, manba, tarix qatorlari, anketa qiymatlari qatorga o'tadi) · U8 "Ichki izoh" doim ochiq, katta (4 qator) · U9 "Yangi lid": Manba (bazada bor edi, ulanmagan edi), viloyatlar ro'yxati; kartada: surunkali kasallik, ariza izohi, manba va kelgan vaqt, yopilish sababi, buyurtma izohi; qo'lda qo'shilgan vazifa uchun "Bajarildi"; yon menyuda yangi lid va kechikkan vazifa soni; Xona: zakazlar soni, qolgan reja, qolgan ish kunlari, ochiq lid → operator lidlari.
U10 Kanbanni yonga surish: doska tepasida ustunlar paneli (nom + soni; bosilsa o'sha ustunga o'tadi, kartochkani shu nomga tashlasa ham bo'ladi), ‹ › tugmalari, sarlavhalar ustida sichqoncha g'ildiragi, bo'sh joydan ushlab tortish. Panel sahifa pastga surilganda ham tepada turadi.
U11 Kanban kartochkasida tez tugmalar: qo'ng'iroq (MicroSIP), raqamni nusxalash (tarixga yoziladi), "Ko'tarmadi" — lidni ochmasdan · ~~U12 rangli kartochkalar~~ — bekor qilindi (2026-12-02), kartochka oldingi ko'rinishida · U13 Ustunni yig'ish (tor chiziq; tanlov cookie'da saqlanadi, ustun nomi bosilsa ochiladi) · U14 "Ichki izoh" qoralamasi shu brauzerda saqlanadi (saqlangach yoki 3 kundan keyin o'chadi) · U15 Tayyor izohlar (bir bosishda qo'yiladi; ro'yxat kodda, `NOTE_TEMPLATES`).
U16 Lid kartasi tartibli va ixcham: hamma bloklar bir xil (neytral chegara, bir xil bo'shliq, rangli ramkalar yo'q); "Mijoz ma'lumoti"da faqat to'ldirilgan qatorlar, bo'shlari bitta qatorda ("Kiritilmagan: …"), "Asosiy" va "Anketa" alohida; tayyor izohlar — "Tayyor izoh" menyusida.
U17 Yon panel — ingichka tasma (faqat belgilar); sichqoncha yaqinlashganda sahifa ustidan ochiladi, sahifa siljimaydi, chiqib ketganda yig'iladi (lidlar, lid kartasi — hamma sahifada). "Panelni ochiq qoldirish" tugmasi uni doim ochiq qiladi (cookie'da eslab qolinadi). Telefonda — avvalgidek menyu tugmasi.
U18 Tuzatishlar: internet uzilsa kartochka "saqlanmoqda"da qotib qolmaydi (joyiga qaytadi, xabar chiqadi); boshqa karta saqlanayotganda yangilanish uni orqaga sakratmaydi; nusxalash ishlamasa "Nusxalandi" chiqmaydi va tarixga yozilmaydi; ustun yig'ilganda ‹ › tugmalari darhol yangilanadi; "Chiqish"da shu kompyuterdagi yozilmay qolgan izohlar o'chiriladi; xonadagi "ochiq lidlar" soni doskaga olib boradi.

### UX tuzatish 2 (2026-12-18) — U19–U23

Muzaffar: "umumiy, mantiqiy, hammasini — ko'rinishi va orqadagi UX ham yaxshilansin". Hamma sahifa 3 rolda (operator, ROP, admin), 1366×768 va 1920×1080, tungi va kunduzgi rejimda, telefonda (375 px) tekshirildi; topilganlar:

U19 **Dashboard:** sahifa ochilganda brauzerda yashirin xato chiqmaydi (grafik nuqtalari ustidagi yozuv); tungi rejimda Dashboard ham qorong'i (hozir oppoq panel edi), kunduzgi ko'rinishi o'zgarmaydi; telefonda yonga surilmaydi (U1); "Buyurtma konversiyasi" kartasi aslida olib qolingan summa ÷ jami sotuv — nomi **"Vykup (summa bo'yicha)"**, Profildagi "Konversiya" (lid → zakaz) bilan adashtirilmaydi.
U20 **Lid kartasi:** qo'ng'iroq vazifasida "Bajarildi" tugmasi bosilsa faqat "natijani tanlang" deb chiqardi (boshi berk). Endi u o'rnida **"Natijani tanlash"** — bosilsa etap tanlash ochiladi; boshqa vazifalarda "Bajarildi" qoladi.
U21 **Sana va vaqt — o'zbekcha, 24 soat:** hamma joyda (qayta qo'ng'iroq, vazifa, buyurtma sanasi, filtr, Analitika) brauzerning "12/19/2026", "10:00 AM" maydonlari o'rniga o'zimizning maydon: "18-dek, juma" va "10:00"; kalendar o'zbekcha (Du…Ya, dushanbadan), bugun belgilangan, o'tgan kunlar (kerak bo'lsa) yopiq; klaviatura bilan ishlaydi (← → ↑ ↓, Enter, Esc); vaqtni yozish ham, ro'yxatdan tanlash ham mumkin.
U22 **"Bugun 18:00"** tez tanlovi vaqti o'tgan bo'lsa (17:45 dan keyin) ko'rsatilmaydi — oldin bosilsa jimgina "1 soatdan keyin" qo'yardi.

U23 (2026-12-19) **"Bugun kerak"** (Xona, Bosh sahifa) butun 1 000 so'mga yuqoriga yaxlitlanadi: "2 200 001 so'm" emas, "2 201 000 so'm". Reja, sotilgan va qolgan summa aniq qoladi. Baza: `…_plan_today_round.sql` (`plan_status`), `scripts/db-release-20261203.mjs` `pending` ro'yxatiga qo'shilgan.

### UX tuzatish 3 (2026-12-19) — U24 lid ekrani va kartasi

Muzaffar: "lid ko'rinishi va ichki dizayni silliq, qulay, ortiqchasiz bo'lsin; kod ixcham bo'lsin". Bajarildi:
- **Karta:** tarix pastdan boshlanadi (chat kabi) — yangi yozuvlar izoh maydoni yonida; bo'sh "Buyurtma" bloki yo'q (zakaz yoki oldingi zakaz bo'lsa chiqadi, "Oldingi: yo'q" yozilmaydi); etap ro'yxati katta harflarsiz; o'z izohingizda "· Operator" yozilmaydi, tarixda o'z harakatlaringiz "Siz"; izohdagi "pin" belgisi faqat sichqoncha kelganda (ajratilgani doim ko'rinadi, telefonda doim); izoh maydoni yozganda o'zi kattalashadi (8 qatorgacha).
- **"Saqlandi" xabari** karta va Kanbanda pastda suzib chiqadi, sahifani surmaydi va 4 soniyada o'zi yo'qoladi; Kanban xatosi "×" bilan yopiladi.
- **Kanban:** kartochkadagi ajratuvchi chiziq olib tashlandi; doskada ikkinchi qidiruv belgisi yo'q (doskaning o'z qidiruvi bor, Ctrl K ishlaydi).
- **Orqa qism:** karta ochilganda vazifalar alohida so'rovda kutilmaydi — `leadCard` bitta so'rovda 3 ta yaqin vazifa va jami sonini beradi.
- Kod: ro'yxat parametrlari bitta `listParams`da; TopBar'dagi ishlatilmagan "card" shoxlari va eskirgan yordam matni olib tashlandi.
- **Etap saqlash:** saqlash javobining o'zi kartani yangilaydi, ortiqcha `router.refresh()` yo'q. Forma faqat saqlash paytida o'chiq turadi, sahifa sekin yangilansa ham kutmaydi. "2" tugmasi saqlash paytida ham Qayta aloqa formasini ochadi.
- **CI beqarorligi (6-dekabrdan beri):** test "2"dan keyin darhol birinchi "Saqlash"ni bosardi; sekin kompyuterda forma hali chiqmagan bo'lib, izohning o'chiq tugmasi ushlanib qolardi. Endi test avval formani kutadi.
Testlar: `tests/e2e/lead-polish.spec.ts`, `tests/db/card-query.test.ts`.

### UX tuzatish 4 (2026-12-19) — U25 lid doskasi va karta ko'rinishi

Muzaffar: "ko'rinishni yaxshilash kerak: lidlar voronkasi va ichki mijoz kartasi". Bajarildi:
- **Doska:** katta ekranda chetlarda bo'sh joy qolmaydi (doska butun kenglikda); 1920 px ekranda 7 ta ustun to'liq ko'rinadi.
- **Karta, keng ekran:** tarix, vazifa qatori va izoh maydoni o'rtada, o'qishga qulay kenglikda (60rem); aylantirish chizig'i chetda qoladi.
- **Karta, telefon:** tarix bo'sh bo'lsa, ekranning yarmini egallamaydi — balandlik yozuvlarga qarab (eng ko'pi ekran balandligi).
- **Karta sarlavhasi:** "Sizga biriktirilgan / Siz yaratgan" alohida belgi emas, ism ostidagi qisqa qatorda: "Sizga biriktirilgan · 1 qo'ng'iroq · 35 kun oldin kelgan". ROP/admin uchun mas'ulni tanlash tugmasi shu qatorda.
Test: `tests/e2e/lead-look.spec.ts`.

### U26 ortiqcha bezaklar (2026-12-19)

U26 **Ortiqcha bezaksiz:** oddiy ma'lumot "tabletka" ichida emas, oddiy matn: tarixdagi kun ("Bugun"), Vazifalar ustunlaridagi son, Xaridorlardagi zakazlar soni, Sozlamalardagi rol va ichki raqam (☎ belgisi o'rniga "ichki raqam 101"). Kartadagi "eski mijoz" U25 da ism ostidagi qatorga o'tgan. Holat yorliqlari (etap, yetkazish, "O'chirilgan") rangli qoladi — ular ma'no beradi. Shisha (blur), kamalak tugma, multfilm rasm ilovada yo'q.

### UX tuzatish 5 (2026-12-23) — U27 qo'ng'iroqlar bir joyda

Maqsad: operator vazifadagi qo'ng'iroqni kamroq bosish bilan tugatsin. Migratsiya yo'q.

- **Vazifalar:** kartochkaning o'zida to'liq telefon, `Qo'ng'iroq`, nusxalash, `Ko'tarmadi` va `Natija` (4.3). Etap formasi Kanbandagi bilan bitta.
- **Navbat:** Vazifalar yoki qo'ng'iroqchadan ochilgan lid kartasida orqaga — "Vazifalar"; `Keyingi` — vaqt bo'yicha navbatdagi qo'ng'iroq. Natija saqlangach ham joyi yo'qolmaydi (manzilda `from=vazifalar&due=…`), `Keyingi` asosiy tugmaga aylanadi. "Bugunga yana N ta" — muddati o'tgan va bugungi qo'ng'iroqlar. J/K ham shu navbatda yuradi.
- **Etap ro'yxati:** tanlash mumkin bo'lgan etap xira ko'rinmaydi; ro'yxat 1366×768 ekranga to'liq sig'adi.
- **Eski xaridorlar:** to'liq telefon, qo'ng'iroq va nusxalash (qaror 2026-11-30 bu ekranda bajarilmagan edi).

### UX tuzatish 6 (2026-12-23) — U28 lid ko'rinishi va mijoz kartasi

Muzaffar topshirig'i: lid ko'rinishi va mijozning ichki kartasini yaxshilash (`ui-ux-pro-max` va Impeccable qoidalari bilan). Dizayn C o'zgarmaydi, baza o'zgarmaydi.

U28 **Lid ko'rinishi va karta:**
- **Vaqt belgisi** (doska, ro'yxat): kechikkan — qizil va "!" belgisi, bugun — sariq va soat belgisi, keyinroq — kulrang, belgisiz. Farq faqat rangda emas. Ochiq lidda vazifa bo'lmasa — "Vazifasiz" (sariq, uzuq chiziqli).
- **Ro'yxat, kompyuter:** qatorda qo'ng'iroq va nusxalash tugmalari (doskadagidek: sichqoncha yoki klaviatura bilan, sensorli ekranda doim). Nusxalash tarixga yoziladi.
- **Ro'yxat, telefon va planshet (1024 px gacha):** jadval o'rniga har lid uch qatorda: ism; telefon; etap va vaqt (yoki summa). Tugmalar 44 px. Yon tomonga surish yo'q.
- **Karta:** buyurtmasi bor lidda "Buyurtma" bloki "Mijoz ma'lumoti"dan tepada (telefonda tarixdan ham oldin), "Kuryerga berish" 1366×768 da surmasdan ko'rinadi. Chap bloklar matni bitta chiziqda. Ism ostidagi qator faktlar orasidan bukiladi.
- **Tarix:** yangi etap nomi qalin va doskadagi rang nuqtasi bilan.
- Tekshirish: `tests/e2e/lead-u28.spec.ts`.

### UX tuzatish 7 (2026-12-23) — U30 uchta rang va umumiy ko'rinish

Muzaffar qarori: mijoz kartasi uchun tasdiqlangan ko'rinishlar butun CRM'ga qo'yiladi. Dizayn C (firuza) ranglari o'rniga endi uchta rang. Migratsiya yo'q.

- **Ranglar:** **Muz** (och ko'k), **Asal** (sariq va qora), **Tun** (to'q ko'k, tungi). To'rtinchi tanlov — **Avto**: kompyuter sozlamasiga qarab Muz yoki Tun. Tanlash: tepadagi rang tugmasi (kartada ham) yoki Profil → Rang; tanlov brauzerda eslab qolinadi. Oldin "Kunduzgi" tanlagan odamda Muz, "Tungi" tanlaganda Tun ochiladi.
- **Bitta uslub:** panellar yumshoq (20 px burchak, och ranglarda chiziqsiz), tugma va bo'lim tanlagichlar yumaloq, maydonlar 14 px. Yon menyu alohida panel, ochiq sahifa to'ldirilgan tugma bilan belgilanadi. Doska va vazifa ustunlari yarim shaffof; etap rangi ustun boshida va nuqtada. Shrift — Onest (tasdiqlangan rasmlardagi).
- **O'qilishi:** matn fonning eng yorqin joyida ham kamida 4.5:1 (WCAG AA). Fon surilmaydi, xiralashtirilgan "shisha" yo'q.
- **Qoida:** yangi ekranda rang faqat `globals.css` tokenlaridan, panel — `panelClass`, tanlagich — `segTrack`/`segItem` (`src/components/ui.tsx`).
- Tekshirish: `src/app/theme-contrast.test.ts`, `tests/e2e/themes.spec.ts`.

### UX tuzatish 8 (2026-12-23) — U31 va U32: mijoz kartasi tasdiqlangan rasmdagidek

Muzaffar tasdiqlagan maket (Muz, Asal, Tun) haqiqiy kartaga 1 ga 1 qo'yildi: joylashuv, ranglar va hamma ochiladigan oynalar. O'lchamlar va soyalar `globals.css`dagi `.kc` bo'limida, komponentlar `src/features/leads/card/`da.

- **Tepa qator:** orqaga · 6 ta etap strelkasi (o'tilganida belgi va vaqti) · Atkaz · Spam · **Chat** · ro'yxatdagi o'rin (yoki "Bugun yana N ta" qo'ng'iroq). Etap bosilsa savoli shu qator ostida bitta qatorda chiqadi va bir bosishda saqlanadi ("Ertaga 10:00"); "Ko'tarmadi" darhol, "Zakaz" — buyurtma oynasi. Esc yopadi.
- **Chap panel (20–30%, tortiladi):** ism, "Yangi/Eski mijoz, mas'ul …", SIP tugmasi va nusxalash, **qo'shimcha kontaktlar** (ismi va raqami), "Asosiy ma'lumotlar", **"Manzil"** (viloyat → shahar/tuman ro'yxatdan, qidiruv bilan; ko'cha), "Qo'shimcha ma'lumotlar", "Savdo". Har javob o'z joyida tahrirlanadi: bosiladi, yoziladi, Enter. Pastda doim **"Buyurtma urish"** (B).
- **Mas'ul xodim:** ROP va admin ism ostidagi nomni bosadi: kim qachondan ishlagan, kimning davrida qaysi buyurtma chiqqan, va **"Almashtirish"** (sababi bilan; ochiq vazifalar ham o'tadi). Operatorda tugma yo'q.
- **"Umumiy chat":** bitta ustun, kunlar varaqda. O'zi yozgani ko'k, boshqalar oq; ism yonida roli va kichik belgisi. O'zgarishlar kun nomi yonida kulrang matn. **@** yozilsa xodimlar chiqadi (operatorning yonida "ROP Bobur"), **"Javob"** yozuvni javob bergan yozuvi ostiga qo'yadi. Filtr bitta: "Hammasi".
- **Chat oynasi (hamma sahifada, qo'ng'iroqcha yonida):** meni belgilagan yoki menga javob yozgan suhbatlar, o'qilmagani soni bilan. Belgilangan xodim boshqa xonadan bo'lsa ham **shu bitta kartani ochadi, o'qiydi va javob yozadi**; etap, vazifa, zakaz va anketani o'zgartira olmaydi.
- **Vazifalar** yozuv qatori ustida: kechikkani qizil, qolgani sokin. Doirachani bosib yopiladi, izoh shart emas. **Etapni o'zgartirish majburiy emas** ("O'zgartirish" bosilsa so'raladi); oxirgi qo'ng'iroq yopilsa keyingisining vaqti so'raladi.
- **Kasallik skriptlari:** mijoz muammosiga mosi o'zi ochiladi ("shu mijoz"). Matnlarni admin **Sozlamalar → Kasallik skriptlari**da yozadi; hozirgilari namuna.
- **"Zakazlar":** mijozning hamma buyurtmalari; shu lidnikida yetkazish tugmalari. "Mijoz olgan: N marta, jami …" ikkinchi buyurtmadan boshlab ko'rinadi.
- **Buyurtma oynasi (U32)** kartada, doskada va "Vazifalar"da bir xil: mahsulotlar, soni, har mahsulot narxi (dona narxi × soni bilan to'ldiriladi, qo'lda o'zgaradi), "Narx jadvalida …" tugmasi (4.6), manzil, yetkazish kuni, kuryerga izoh. Ehtiyot qoidalari sariq qatorda, taqiqlamaydi.
- **Telefon:** etaplar → mijoz → "Umumiy chat | Ma'lumot | Kasallik skriptlari | Zakazlar".
- **Kartadan olib tashlandi** (rasmda yo'q): rang tugmasi (profilda va tepa qatorda bor), izohni ajratib qo'yish (pin), alohida "Ehtiyot bo'ling" bloki (endi javob yonida belgi va buyurtma oynasida).
- **Baza (faqat qo'shuvchi):** `20261224000000…000300` — `customer_contacts`, `customers.district` va ko'cha, izohga javob va belgilash (`note_mentions`), o'qilganlik, `close_task`, egasi tarixi, buyurtma izohi, `sales_scripts`.
- Tekshirish: `tests/db/card-people.test.ts`, `card-work.test.ts`, `card-query.test.ts`, `tests/e2e/card-layout.spec.ts`, `src/app/theme-contrast.test.ts`.

Tashqi narsa kerak (joyi kartada tayyor): suhbat yozuvi — SIP provayder; AI xulosa — AI xizmati va kaliti; kuryer va logistika chatda yozishi — ularga login va rol.

### UX tuzatish 9 (2026-12-24) — U33: yon panel, sodda doska va bitta "Xabarlar"

Muzaffar tasdiqlagan maket (Muz, Asal, Tun; kompyuter va telefon) CRM'ga 1 ga 1 qo'yildi. Ranglar `globals.css`dagi `.nv` bo'limida; panel `src/components/side-panel.tsx`, telefon qatori `bottom-bar.tsx`, Xabarlar `src/features/notifications/messages.tsx`, doska `src/features/leads/kanban.tsx`.

- **Yon panel (228 px):** tepada AJR CRM belgisi va yig'ish tugmasi (yig'ilganda 64 px; tanlov eslab qolinadi, sichqoncha kelganda o'zi ochilmaydi; sahifa faqat shu tugma bosilganda sirpanadi, karta ochilganda joyida turadi). "Ish": Bosh ekran, Lidlar (yangi lidlar soni), Vazifalar (kechikkanlar soni), ROP/adminga Xona va Kuryerlar. "O'sish": Analitika, AI agent. "Baza" menyuda emas, doskaning tepasida: **Lidlar | Baza**.
- **Oxirgi ochilganlar:** shu kompyuterda oxirgi ochilgan 5 ta mijoz, etap rangi bilan. Brauzerda faqat lid raqamlari turadi, ism va etap har safar serverdan huquq bo'yicha olinadi; "Chiqish"da o'chadi.
- **"Oy rejasi"** (operatorda): foiz va bugungi savdo — `plan_status`dan, bosh ekrandagi bilan bir xil.
- **Pastda operator:** bosilsa menyu — ism, rol va xona, ichki raqam, Mening profilim, Parolni almashtirish, Rang (Muz, Asal, Tun, Avto), Chiqish.
- **Tepa qator (doska):** Lidlar | Baza · qidiruv · Kanban | Ro'yxat · Filtr · Xabarlar · Yangi lid. Import, eski xaridorlar, ish navbati, sabablar va Excel eksport "Filtr" ichida. Jami son qidiruv yoki filtr yoqilganda va ro'yxatda ko'rinadi.
- **Doska kartasi bitta xil:** ism, telefon, oxirgi izoh (bir qator), vaqt ("24-dek, 07:47") va qo'ng'iroq tugmasi. Kechikkani faqat kichik qizil belgi bilan. Zakazda izoh o'rnida summa, atkaz va spamda sababi, vaqti — etapga o'tgan payt. Ko'tarmadi va nusxalash sichqoncha kelganda. Mahsulot, manba, mas'ul — sichqoncha ustida va ro'yxatda.
- **Ustunlar 236 px** (keng ekranda joy qolsa kengayadi), etap rangi tepasida va sonida. Oxirgi ustun chetda kesilib turadi: doska yonga suriladi.
- **Surish:** karta ko'tarilganda pastda **Zakaz · Atkaz · Spam** chiqadi, qo'yib yuborilsa yo'qoladi. Etap qoidalari o'zgarmadi (`dropMode`).
- **Xabarlar** (chat va qo'ng'iroqcha o'rniga): meni belgilagan xabarlar, menga kelgan yangi lidlar, pastda kechikkan vazifalar soni. Belgi soni — o'qilmagan xabar va yangi lidlar (vazifalar kirmaydi). **"Hammasi o'qildi"** — `mark_messages_read()` (xabarlar o'qilgan, yangi lidlar "ko'rilgan" bo'ladi; lidning etapi o'zgarmaydi).
- **Telefon va planshet:** chap menyu o'rniga pastda 5 tugma: Bosh ekran, Lidlar, Vazifalar, Analitika, Yana. Doskada etaplar tepada yonma-yon, bitta etap ochiq; qidiruv belgisi bosilsa qidiruv, filtr va ro'yxat chiqadi.
- **O'rniga kelgan eski qarorlar:** U17 va D8 (sichqoncha kelganda ochiladigan panel, operator tepada, alohida qo'ng'iroqcha), V1 (kartada operator va rangli muddat), U25 (ekranda faqat butun ustunlar), U30 (tepa qatordagi rang tugmasi).
- **Baza (faqat qo'shuvchi):** `20261224000500_u33_messages_seen.sql` — `users.messages_seen_at`, `mark_messages_read()`.
- Tekshirish: `tests/e2e/panel-board.spec.ts`, `tests/db/messages.test.ts`, `src/lib/ui-prefs.test.ts`, `src/features/leads/kanban-status.test.ts`, `src/app/theme-contrast.test.ts`.

"Zakaz yo'li" va **Uspeshka** ustuni: 17-bo'lim, B1.4.

### UX tuzatish 10 (2026-12-24) — U34: yangi bosh ekran va xonalar reytingi

Holat: ✅ 2026-12-24. Muzaffar tasdiqlagan maket ("Yangi: bosh ekran va reyting", Muz, Asal, Tun; kompyuter va telefon) CRM'ga 1 ga 1 qo'yildi. 4.1 dagi eski rasm va 13.5 dagi "faqat o'z xonasi" qoidasi o'rniga shu bo'lim amal qiladi. **Bosh ekranning ko'rinishi 2026-12-26 dan U40 bo'yicha; hisob qoidalari shu yerda.**

- **Tepa qator:** "Salom, ism" va sana · Umumiy | Reyting · qidiruv · Xabarlar · Yangi lid.
- **Shu oy (4 ta raqam):** Chiqargan zakaz va Tasdiqlangan zakaz (summasi katta, soni kichik), Olgan lidlar (bugun nechta yangi), Kutilayotgan zakaz (bugun nechtasi).
  - **Chiqargan** — shu oy yozilgan hamma zakaz, keyin bekor qilingani ham. **Tasdiqlangan** — ROP tasdiqlagan va bekor bo'lmagani (B1.4); oylik, reja va reyting shundan hisoblanadi.
  - **Olgan lidlar** — shu oy "Lidlar"ga kelgan, hozir operatorga biriktirilgan lidlar (Bazaga qo'shilgani kirmaydi).
  - **Kutilayotgan** — "Lidlar" doskasida "Most zakaz" etapidagi mijozlar (Bazadagilar o'z doskasida); "bugun" — keyingi aloqa vaqti bugun yoki o'tib ketgan.
- **Shu oy oyligim:** jami oylik katta raqamda, ostida "Zakazlardan 10%" va "Fiksa", pastda "1 mln fiksagacha qoldi" va yo'lak (har 40 mln). Hisob — 4.5, `pay_calc`.
- **Savdo:** Kunlik (soat sayin), Oylik (kun sayin) o'sib boradigan chiziq, Yillik — 12 oy ustuni. Taqqoslash: kun — kechagi shu payt bilan, oy — o'tgan oyning shu kuni bilan, yil — savdo bo'lgan birinchi oy bilan oxirgi tugagan oy. Summa — chiqarilgan zakazlar.
- **Telefon qilish kerak** (kechikkan va bugungi qo'ng'iroqlar) va **Kutilayotgan zakazlar:** ism, telefon, vaqt, qo'ng'iroq tugmasi. Kompyuterda ro'yxat o'z ichida suriladi (30 tagacha), telefonda 6 tasi ko'rinadi.
- **ROP va admin:** shu ekran, xona yoki hamma xonalar raqami bilan; oylik o'rnida operatorlar rejasi.
  ROPda "Chiqargan" va "Tasdiqlangan" — xona lidlarining hamma zakazlari; reja va reyting — faqat faol operatorlar yozgani. Shuning uchun ROP o'zi yozgan yoki ishdan ketgan operator yozgan zakazda bu raqamlar farq qilishi mumkin.
- **Reyting:** "Mening xonam" | "Xonalar", Bugun | Shu oy (ochilganda — Shu oy). Tartib o'zgarmadi: tasdiqlangan zakazlar soni, teng bo'lsa summa. "Xonalar"ni hamma ko'radi: xona, ROP, zakaz soni, summa, reja foizi; oylik va reja summasi ko'rinmaydi. Adminda "Operatorlar" | "Xonalar".
- **Bosh ekrandan olindi:** vykup, yetkazilgan summa va lidlar doirasi — ular Analitikada; "Mening rejam" — yon panel va profilda.
- **Baza (faqat qo'shuvchi):** `20261224000600_u34_home.sql` — `home_summary()`, `rooms_rating()`, ikkita indeks.
- Tekshirish: `tests/db/home.test.ts`, `src/features/dashboard/chart.test.ts`, `tests/e2e/home.spec.ts`.

### UX tuzatish 11 (2026-12-24) — U35: tez va yumshoq CRM

Muzaffar: "CRM qattiq, o'tish tezligi noqulay". Ko'rinish (U30–U34) o'zgarmadi, ishlashi tezlashdi.

- **Sahifa bosishdan oldin tayyorlanadi:** sichqoncha havola yoki kartada 60 ms tursa (telefonda barmoq tekkanda) o'sha sahifa olib qo'yiladi — `src/components/fast-nav.tsx`. Bosh ekran, Lidlar va Vazifalar CRM ochilganda bir marta, mijoz kartasida esa keyingi mijoz o'zi tayyorlanadi.
- **30 soniyalik xotira** (`next.config.ts`, `staleTimes`): hozirgina ko'rilgan sahifa darhol ochiladi. O'zim saqlagan har o'zgarish bu xotirani bo'shatadi; hamkasb o'zgartirgani ko'pi bilan 30 soniyada ko'rinadi (eski karta ustiga yozib bo'lmaydi: `stage_version`).
- **Doska joyini eslab qoladi:** kartadan qaytganda ustun va surilgan joy o'sha-o'sha.
- **Kutish bo'lsa** tepada ingichka chiziq yuradi. Sahifa va oynalar 140–160 ms da yumshoq chiqadi, tugma bosilganda sezilarli javob beradi ("kamroq harakat" sozlamasida o'chadi).
- **Filtrlar** (Analitika, Kuryerlar): tanlash bilan darhol ishlaydi, "Ko'rsatish" tugmasi yo'q, sahifa qayta yuklanmaydi (`filter-form.tsx`). Kuryerlarda ham o'zbekcha sana maydoni.
- **Vazifalar:** "Vazifa qo'shish" sarlavha qatorida, kartalarga ko'proq joy. **Ro'yxat:** qatorlar bir qatorli. **Eski xaridorlar** telefonda: qidiruv va tugmalar ustma-ust tushmaydi, har mijoz alohida blok.
- Tekshirish: `tests/e2e/fast-nav.spec.ts`, `src/lib/page-href.test.ts`.

### UX tuzatish 12 (2026-12-25) — U36: mijoz kartasi yangi ko'rinishda

Maketni Muzaffar tasdiqladi (25-dekabr). `docs/design/kartochka/` (B2) o'rniga shu bo'lim amal qiladi.

- **Etaplar:** ikonkali aylanalar ingichka chiziqda, hozirgisi to'ldirilgan, o'tilganida ✓ va vaqti. Hammasi 860 px oynada ham ko'rinadi. "Uspeshka"ni logistika belgilaydi (B1.4), bosilsa shuni aytadi.
- **Chap panel:** Salomatligi, Kim uchun, Manzil, Qo'shimcha. Javobsiz allergiya va surunkali kasallik — sariq "So'rang". "← Lidlar", Chat va "2 / 147" shu panel tepasida (telefonda — eng tepada).
- **Chat:** pufaksiz. O'zgarish — ramkada "eski → yangi" qatorlari; bir kishi 10 daqiqa ichida ketma-ket kiritgan maydonlar bitta ramkada. Yopilgan vazifa natijasi bilan chiziqda, kechikkan vazifa qizil. Izlash bor. Sog'liq javobining o'zi tarixga yozilmaydi, faqat qaysi maydon yangilangani.
- **Vazifa:** izoh maydoni ustida eng yaqini, qolgani "yana N ta". Qo'yish, ko'chirish va yopish — shu joyda ikki qatorli shakl: +1 soat / Ertaga / +3 kun, kichik kalendar, soat yoziladi. Yopishda Gaplashdim / Ko'tarmadi; etap faqat tepada o'zgaradi. Vazifani o'ziga, lid operatoriga yoki operator o'z ROP'iga qo'yadi.
- **Kasallik skriptlari:** kasallik sahifasi (sog'lom/kasallikda rasmi, tanadagi joylar, raqam shkalasi, moddalar va dalili, shifokor davosi, "Qo'ng'iroqda" paneli), shikoyat bo'yicha izlash. Matnlar kodda (`illness.ts`), manbasi bilan, **qoralama: shifokor tekshirishi kerak**. "Davolaydi", "kafolat" deyilmaydi. Admin yozgan skript o'sha kasallik sahifasida "Savdo skripti" bo'lib chiqadi. Javoblar `customer_profile.answers`da.
- **Baza (faqat qo'shuvchi):** `20261225000000_u36_card.sql`.
- Tekshirish: `tests/db/card-history.test.ts`, `src/features/leads/card/*.test.ts`, `tests/e2e/card-layout.spec.ts`.

### UX tuzatish 13 (2026-12-25) — U37: kasallik bo'limi sodda va to'liq

Muzaffar topshirig'i (25-dekabr): bir qarashda tushunarli, ko'proq kasallik, mijozning belgilari va bosqichi CRM'da, mahsulot tavsiyasi.

- **24 kasallik, 7 guruh** (Yurak-tomir, Qand-qon, Asab-uyqu, Bo'g'im-suyak, Oshqozon-jigar, Nafas, Siydik-jinsiy), oldida "Shu mijoz"; adminning boshqa skriptlari — "Boshqa". Nomi yoki belgisi bo'yicha izlash.
- **Sahifa tartibi:** odam rasmida raqamlangan belgilar va "Davolanmasa" → bosqichlari (raqam yozilsa, bosqichi ko'rinadi) → qaysi mahsulot → ichki ko'rinish, moddalar, shifokor davosi. Yonida "Qo'ng'iroqda".
- **Belgilash:** belgi va bosqich bosilsa mijozga yoziladi, chap panelda ko'rinadi. `save_illness()` → `customer_profile.illnesses`; bo'sh "Muammosi"ga kasallik nomi yoziladi. Tarixda faqat "yangilandi", eksportga tushmaydi. Faqat lidni o'zgartira oladigan xodim yozadi.
- **Mahsulot tavsiyasi** (`products.ts`): tarkibi ajrsedana.site'dan, foydasi tibbiy manbadan (saytdagi va'dadan emas). Yosh, jins, homiladorlik, allergiya, surunkali kasallik va admin ehtiyot qoidalari hisobga olinadi. Mos mahsulot bo'lmasa, ochiq aytiladi. "Shuni tanlash" lid mahsulotini qo'yadi, zakazni to'xtatmaydi.
- **"Taxminiy"** belgisi matn va tavsiyada shifokor tekshirguncha turadi (Muzaffar qarori).
- **Saytda yo'q ma'lumot:** Women, Kids va vitaminlar miqdori, kunlik me'yorlar; Ocean Estet for Men umuman yo'q. Qora Sedana saytda bor, CRM mahsulotlarida yo'q.
- **Baza (faqat qo'shuvchi):** `20261225010000_u37_illnesses.sql`.
- Tekshirish: `tests/db/illnesses.test.ts`, `src/features/leads/card/{illness,products}.test.ts`, `tests/e2e/card-layout.spec.ts`.

### UX tuzatish 14 (2026-12-24) — U38: jonli kirish sahifasi

Muzaffar: login sahifasi AJR Sedana mavzusida, professional va jonli bo'lsin; kirish usuli o'zgarmasin.

- **Ko'rinish:** bir tomonda to'q sahna va ochiladigan **sedana guli**, ikkinchi tomonda "Xayrli tong / kun / kech" (Toshkent vaqti), login va parol. Telefonda gul tepada. Uch rang: Muz, Asal, Tun. Logotip va shior — ajrsedana.site'dan.
- **Harakat:** gul sahifa ochilganda bir marta ochiladi, keyin sekin tebranadi, urug'lar tushadi; tekshirish paytida changchilari aylanadi. "Kamroq harakat" sozlamasida hammasi to'xtaydi. Rasm serverda chiziladi, brauzerga skript qo'shilmaydi.
- **Qulaylik:** xatodan keyin login qoladi va kursor parolda turadi; Caps Lock yoqilgan bo'lsa aytiladi.
- **O'zgarmadi:** login + parol, urinishlar cheklovi, sessiya. Baza o'zgarmadi, shuning uchun bitta commitni qaytarish kifoya.
- Tekshirish: `tests/e2e/login.spec.ts`, `src/lib/greeting.test.ts`, `src/app/theme-contrast.test.ts`.

### UX tuzatish 15 (2026-12-26) — U39: AJR logotipi va AJR ranglari

Muzaffar: nom AJR CRM bo'lib qoladi, logotip AJR'ning o'ziniki, uslub o'zgaradi.

- **Logotip** (`src/components/logo.tsx`, `src/app/icon.png`, `apple-icon.png`): AJR'ning asl oltin logotipi, hamma joyda bitta. Kirish sahifasida gul o'rnida, yon panelda nom yonida, brauzer va telefonda qora kvadratda.
- **Ranglar:** "Muz" (ko'k) o'rniga "Sedana": iliq oq maydon, qora, oltin faqat asosiy tugma va tanlangan joyda. "Tun" ham qora va oltin. "Asal" qoldi. Yon panel hamma ko'rinishda qora.
- **O'zgarmadi:** etap ranglari, tugmalar joyi, ish tartibi, baza.
- Tekshirish: `src/app/theme-contrast.test.ts`, `tests/e2e/themes.spec.ts`, `tests/e2e/login.spec.ts`.

### UX tuzatish 16 (2026-12-26) — U40: bosh ekran, ikkinchi ko'rinish

Holat: ✅ 2026-12-26. Muzaffar: tepa qator qotib turmasin va ixcham bo'lsin; raqamlar tabiiy tilda yozilsin; grafik jamlanib boradigan chiziq bo'lmasin; "Buyurtmalar" eng pastda turmasin. Tasdiqlangan chizma ("B" varianti, 5 karta) CRM'ga qo'yildi. U34 dagi tepa qator, "Shu oy", "Shu oy oyligim" va "Savdo", 17-bo'limdagi pastki "Buyurtmalar" qatori o'rniga shu bo'lim amal qiladi; reyting, "Telefon qilish kerak" va "Kutilayotgan zakazlar" o'zgarmadi.

- **Tepa qator:** salomlashuvning o'zi — qidiruv: "Salom, ism. Kimni qidiramiz?". O'ngda Umumiy | Reyting, Xabarlar, Yangi lid (ROP va adminda Excel eksport). Sahifa pastga surilsa, qator ketadi; burchakda faqat uchta dumaloq tugma qoladi: qidiruv, xabarlar, yangi lid. Boshqa sahifalarning tepa qatori o'zgarmadi.
- **Shu oy — 5 ta karta:** belgi, nom, katta raqam, oyning kichik chizig'i, bitta qisqa izoh. Karta bosilsa, o'sha ro'yxat ochiladi.
  - Operator: *Shu oy oyligim*, *Olgan lidlaringiz*, *Olishga yaqin mijozlar*, *Yozgan zakazlaringiz*, *ROP tasdiqlagani*. ROP: *Xona rejasi*, *Xona olgan lidlar*, *Olishga yaqin mijozlar*, *Xona yozgan zakazlar*, *Tasdiqlangan zakazlar*. Admin: *Hamma xonalar rejasi*, *Kelgan lidlar*, *Olishga yaqin mijozlar*, *Yozilgan zakazlar*, *Tasdiqlangan zakazlar*.
  - Hisob U34 dagidek; "Olishga yaqin mijozlar" — "Most zakaz" etapi (oldin "Kutilayotgan zakaz"). Foiz — o'tgan oyning shu kuniga nisbatan.
  - Birinchi karta o'z ostida tafsilotni ochadi: oylik nimadan yig'ilgani va fiksagacha qancha qolgani; ROP va adminda bugun kerak, bugun sotildi, rejagacha qoldi va "Boshqarish". Esc yoki boshqa joyni bosish yopadi.
- **Savdo:** har kun (Kunlikda — har soat) **o'z summasi** bilan, jamlanmaydi; kulrang chiziq — o'tgan oy (kecha). Yillik — 12 oy ustuni. Sichqoncha (telefonda barmoq) ostida: kun, summa, zakazlar nima bo'lgani (Uspeshka, Yo'lda, Atkaz), o'tgan oyning shu kuni. Katta raqam va taqqoslash oldingidek.
- **Zakazlar qayerda:** grafik yonida — hamma zakazlar va Uspeshka, Yo'lda, Atkaz ulushi. Uspeshka va Atkaz Buyurtmalar bo'limining o'z tabini ochadi, "Yo'lda" — hamma zakazlar ro'yxatini (u yerda uch tabga bo'lingan: ROP tasdig'ida, Logistikada, Kuryerda). "Shu oy" tugmasi boshqa kunlarni tanlaydi. "Yo'lda" — hali tugamagan hamma zakaz (ROP tasdig'ini kutayotgani ham).
- **Ranglar:** U39 dagi AJR ranglari: Sedana va Asalda birinchi karta qora va oltin, Tunda to'q oltin; grafik va zakazlar yo'lagi ham shu ranglarda. Qolgan to'rt kartaning o'z och rangi bor (chizma ko'k "Muz"da tasdiqlangan edi, U39 uni almashtirdi).
- **Sig'ishi:** 1700×805 oynada hammasi surilmasdan ko'rinadi. Telefonda tartib: bo'limlar, kartalar, savdo, zakazlar, qo'ng'iroqlar, kutilayotganlar.
- **Baza (faqat qo'shuvchi):** `20261229000000_u39_home_days.sql` (raqam U39 band bo'lishidan oldin yozilgan) — `home_summary()` ga kunlik va soatlik raqamlar, bitta indeks. Eski kalitlar qoldi, shuning uchun qaytarish — oldingi commitga.
- Tekshirish: `tests/db/home.test.ts`, `src/features/dashboard/chart.test.ts`, `curve.test.ts`, `src/app/theme-contrast.test.ts`, `tests/e2e/home.spec.ts`, `tests/e2e/orders-section.spec.ts`.

### UX tuzatish 17 (2026-12-27) — U41: operator ekranlari soddalashdi

Muzaffar topshirig'i (27-dekabr, 6 ta rasm bilan). U30, U33 va U39 dagi "Asal", "Avto" va profil menyusidagi rang tanlovi o'rniga shu bo'lim amal qiladi.

- **Ikki ko'rinish:** Kunduzgi va Tungi. "Asal" va "Avto" olib tashlandi; birinchi kirishda kompyuter sozlamasi, keyin tanlov eslab qolinadi. Tugma (quyosh | oy) tepa qatorda, "Yangi lid" yonida; telefonda "Yana" ichida. Ikkala ko'rinishning ranglari Muzaffar yuboradigan namunalar bo'yicha qayta ishlanadi (hali emas).
- **Profil menyusi** bosh ekranda oq bo'lib qolib, yozuvi o'qilmas edi — tuzatildi.
- **Mening profilim:** rasm, ism, rol va xona, login, ichki raqam, telefon, parolni almashtirish. Narxlar, rang va ikkinchi "Chiqish" yo'q. Rasm brauzerda 320×320 JPEG qilinadi (olingan joyi haqidagi ma'lumot ham o'chadi), yon panelda ham ko'rinadi.
- **Buyurtmalar va logistikaning Zakazlari:** tab nomi va soni ajratildi (son alohida belgida).
- **Analitika:** hammaga bitta sodda sahifa — 4 ta raqam, "Lidlar qayergacha yetdi", "Nega olishmadi", qo'ng'iroqqa eng yaxshi vaqt. To'liq hisobotlar faqat ROP va adminda, "Batafsil" tabida.
- **Lidlar:** "Yangi lead" ustunida "+ Yangi lid". Yig'ilgan yon panel logotip bosilsa ochiladi; yig'ish — oldingi belgida.
- **Vazifalar:** 3 ta maket ko'rsatildi; Muzaffar A (Navbat) ni tanladi — U42.
- **Baza (faqat qo'shuvchi):** `20261230000000_u41_profile.sql` — `users.phone`, `users.photo_at`, `user_photos` (kim xodimni ko'rsa, rasmini ham ko'radi; JPEG, 200 KB gacha), `set_my_phone()`, `set_my_photo()` (faqat o'ziniki). Qaytarish — oldingi commitga.
- Tekshirish: `tests/db/profile.test.ts`, `tests/e2e/profile.spec.ts`, `tests/e2e/themes.spec.ts`, `src/app/theme-contrast.test.ts`.

### UX tuzatish 18 (2026-12-27) — U42: Vazifalar — navbat

Muzaffar 3 ta maketdan **A (Navbat)** ni tanladi. Tartibi 4.3 da; U27 dagi vazifa kartochkasi va ustunlar orasida sudrash o'rniga shu amal qiladi (vaqt `Vaqtini surish` bilan o'zgaradi).

- **Telefonda:** avval hozirgi mijoz, pastida navbat; qator bosilsa, mijoz tepada ochiladi.
- **Ikki marta bosish himoyasi:** keyingi mijoz o'zi chiqqach, 0,7 soniya natija tugmalari bosilishni qabul qilmaydi — tez ikki bosish keyingi mijozni ham yopib qo'ymasin.
- **"Spam"** kam ishlatiladi, shuning uchun oltita natija ostida sokin tugma.
- **Baza (faqat qo'shuvchi):** `20261231000000_u42_task_queue.sql` — `v_tasks_done_today`, `v_lead_calls` (ikkalasi ham foydalanuvchining o'z ruxsati bilan) va bitta indeks. Qaytarish — oldingi commitga.
- Tekshirish: `tests/db/call-queue.test.ts`, `src/features/tasks/next.test.ts`, `tests/e2e/calls.spec.ts`.

### UX tuzatish 19 (2026-12-27) — U43: ikki rejimning yangi ranglari
Namuna: Muzaffar yuborgan 6 ta rasm ("dark mode bilan light mode shunga yaqin va bundan ham yaxshiroq").

- **Kunduzgi:** och osmon rang fon, oq kartalar, yarim shaffof yon panel va ustunlar. **Tungi:** ko'k-yashil fon, kulrang-ko'k kartalar (namunadan o'lchangan). Oldingi qora-oltin ranglar o'rniga asosiy rang — ko'k; oltin faqat logotipda.
- **Yon panel** rejimga qarab o'zgaradi (oldin doim qora edi); logotip o'zining to'q katagida turadi. Kirish sahifasi to'q ko'k.
- **Doska:** ustun boshi bosqich rangiga ozgina bo'yaladi. **Avatar:** har ismning o'z rangi bor (`faceColor`); qizil ishlatilmaydi, chunki u "Atkaz" va "kechikdi" ma'nosida.
- **Sayqal** (Muzaffar: birinchi variant "juda og'ir, ko'zga xunuk"): to'la ko'k rang — asosiy tugma, qo'ng'iroq va hozirgi bosqich uchun; tablar, rejim tugmasi, avatar va sanoqlar och tusda. Vazifalardagi natija tugmalari rangli emas, oldida rangli nuqta.
- Namunadagi katta rasmli banner qo'yilmadi: bosh ekranda ish ro'yxatini pastga suradi.
- Joylashuv, tugmalar va biznes qoidalari o'zgarmadi. Kontrast: `src/app/theme-contrast.test.ts`.

### UX tuzatish 20 (2026-12-27) — U44: doskada qaysi lid va kimning vaqti o'tgan
- **Karta ustida** sichqoncha qo'l belgisiga aylanmaydi (faqat sudrayotganda ushlash belgisi). Karta 2 px ko'tariladi, orqasida bosqich rangida kichik chiroq yonadi. Klaviatura bilan tanlanganda ham chiroq bor; "harakatni kamaytirish" yoqilgan kompyuterda sakrash silliqlanmaydi.
- **Qo'ng'iroq vaqti o'tgan** karta: och qizil fon, ingichka qizil hoshiya, sana qizil belgida; chirog'i ham qizil. Yangi lid, zakaz va yopilgan lid bunday bo'yalmaydi. Ko'p karta kechikkanda doska qizarib ketmasligi uchun rang ataylab och.

## 16. v3 — amoCRM o'rnini bosish: UX va dizayn (2026-12-05)

Kontekst: AJR CRM ishlamay qolgan alohida ERP o'rnini bosadi. 100+ operator, 6–7 ROP. Operatorlar amoCRM'dan keldi: karta pastidagi yozuv qatori, sodda voronka, vazifa/eslatmalarni yaxshi ko'rgan. Muammolar: Kanbanda lid topish, kartada ish sekin, "kimga qachon" noaniq, ko'z charchaydi. Kompyuterlar aralash (1366×768 va 1920×1080).

| # | Bo'lak | Qisqacha | Holat |
|---|---|---|---|
| V1 | Kanban kartochkasi | Faqat: ism, telefon, operator, oxirgi izoh (2 qatorgacha), muddat (kechikkan — qizil, bugun — sariq, keyin — kulrang; qisqa: "10:32", "kecha", "7-dek"). Mahsulot, manba, urinish, to'liq vaqt — sichqoncha ustida. Tez tugmalar faqat sichqoncha kelganda (telefonda doim) | ✅ |
| V2 | Rejim | Birinchi ochilishda kompyuter sozlamasi; tanlov eslab qolinadi; Profilda "Muz / Asal / Tun / Avto" (U30; oldin "Kunduzgi / Tungi / Avto") | ✅ |
| V3 | Dashboard eslatmalari | Faqat vaqt yorlig'i rangli (butun qator qizil emas) | ✅ |
| V4 | Lid kartasi | Bir bosishda natija (Ko'tarmadi; Qayta qo'ng'iroq: 1 soat / ertaga 10:00 / tanlash; Maslahatlashadi; Most zakaz; Zakaz; Atkaz), pastda "Izoh \| Vazifa" yozuv qatori, klaviatura tugmalari; karta to'liq ekranda (yon menyu va tepa qatorsiz, faqat "← orqaga") | ✅ |
| V5 | 3 dizayn varianti | Oq va qora; 3 variant (A Oltin tun, B Kosmos, C Firuza shisha) ko'rsatildi; C tanlandi va qo'llandi. Ranglar `globals.css` tokenlarida, kontrast testi `src/app/theme-contrast.test.ts` (WCAG AA). **2026-12-23 dan o'rniga U30: Muz, Asal, Tun** | ✅ C → U30 |
| V6 | AI agent | CRM ichidagi vazifa va izohlarni o'qib savollarga javob beradi. Xizmat sozlamada (OpenAI / Gemini / Grok); ism va telefon "Mijoz #N" bilan almashtiriladi, anketa yuborilmaydi; har kim faqat o'z ko'radigan ma'lumotini so'raydi | ☐ reja tayyor (pastda) |
| — | Telegram/Instagram chatlari | Keyingi bosqich | ☐ |

Deploy: testlar o'tgach to'g'ridan `main` → Production (hozir haqiqiy operator ishlamayapti). Faqat qo'shuvchi migratsiyalar.

### V7 reja — Kanban va karta tuzatishlari (2026-12-05, foydalanuvchi ro'yxati)

| # | Muammo | Yechim |
|---|---|---|
| 1 | Kanban: telefon va sana yopishgan, deyarli hamma sana qizil, ustun sonlari kartalar bilan mos emas; mas'ul hamma kartada bir xil | Sana telefon qatoridan chiqadi (karta o'ng-yuqorisida yoki alohida qatorda, kesilmaydi). Qizil rang hisobini tekshirish: faqat ochiq vazifasi o'tganlar qizil. Ustun soni va ko'rsatilgan kartalar sonini solishtirish (ko'rsatilmaganlar uchun "yana N ta" qatori). Operatorga mas'ul qatori ko'rsatilmaydi (hammasi o'ziniki), ROP/admin uchun qoladi |
| 2 | Pastdagi gorizontal surish chizig'i ko'rinmaydi | Doskaning pastida doim ko'rinadigan, qalinroq va rangli surish chizig'i |
| 3 | To'liq ekran kartada ichki tartib buzilgan (natija tugmalari kesilgan, o'ngda bo'sh joy) | 8–10-bandlar bilan birga chap panel qayta tartiblanadi, 1366×768 va 1920×1080'da tekshiriladi |
| 4 | Vazifani yopib bo'lmaydi | Vazifa qatorida "Bajarildi" tugmasi (`complete_task` bazada bor) |
| 5 | Vazifa yozuv qatorida | Vazifa yozuv qatori ustida ixcham qator: matn, vaqt, "Bajarildi", "Vaqtini o'zgartirish". Rang: kechikkan — qizil, bugun — to'q sariq, keyin — kulrang. Yuqoridagi "Keyingi qadam" bandi olib tashlanadi; "Ichki izoh" yorlig'i o'rnida "+ Vazifa qo'yish" |
| 6 | Tezkor tugmalar oynasi ortiqcha | Oyna va "⌨ ?" tugmasi olib tashlanadi; asosiy tugmalar (1, 2, N, T, C, J, K) ishlashda davom etadi, tugmalar ustidagi `title`da ko'rinadi |
| 7 | "Tayyor izoh" menyusi qayta bosilganda yopilmaydi; o'z izohini qo'shib bo'lmaydi | Tugma ochadi/yopadi (Esc va tashqariga bosish ham). Menyuda "+ Qo'shish": operator o'zi uchun izoh qo'shadi/o'chiradi, faqat o'zi ko'radi. Yangi jadval `note_templates` (user_id, text ≤ 300, RLS — faqat o'ziniki), qo'shuvchi migratsiya |
| 8 | Chap panel kengligini o'zgartirish | Ikki panel orasida tortiladigan ajratgich: 20% … 30%, klaviatura bilan ham (← →); tanlov brauzerda eslab qolinadi |
| 9 | "Mas'ul" qatori | Qator olib tashlanadi. Operatorga ism yonida teg: "Siz yaratgan" yoki "Sizga biriktirilgan". ROP/admin uchun teg — operator ismi, bosilsa almashtirish menyusi |
| 10 | "Ko'tarmadi" etap bloki va "Qo'ng'iroq natijasi" — ikki alohida narsadek | Bitta blok: tepada joriy etap + urinish (1/5) + vaqt, ostida natija tugmalari 2 ustunli to'r (nomlar kesilmaydi), joriy etap belgilangan |

Holat: ✅ hammasi bajarildi (2026-12-05). Qizil sanalar: yangi lidga darhol "hozir qo'ng'iroq" vazifasi qo'yiladi, shuning uchun qo'ng'iroq qilinmagan lid haqiqatan kechikkan; yopilgan lidda sana endi chiqmaydi. Ustun sonlari to'g'ri edi — 60 tadan ortig'i uchun ustun pastida "yana N ta". Qo'ng'iroq vazifasini "Bajarildi" bilan yopib bo'lmaydi (baza `NEED_RESULT`) — natija tanlanganda o'zi yopiladi. Migratsiya: `20261209000000_note_templates.sql`.

Tartib: avval testlar (e2e: vazifa yopish, tayyor izoh qo'shish/yopish, ajratgich chegaralari, operator kartasida mas'ul yo'qligi; db: `note_templates` RLS), keyin kod. Tekshiruv 1366×768 va 1920×1080, kunduzgi va tungi rejimda. Keyin `main`.

### V6 reja — "AI maslahat" (lid kartasida), 2026-12-05 qarorlari

Qarorlar: 1-versiya faqat **lid uchun maslahat** (ma'lumotga savol va kunlik xulosa — keyin). Xizmat **OpenAI**; kalit va model faqat Vercel'da: `OPENAI_API_KEY`, `AI_MODEL` (ixtiyoriy `AI_BASE_URL` — keyin Gemini/Grok uchun, OpenAI bilan bir xil API). **Anketa yuborilmaydi.** Mahsulot ma'lumoti Sozlamada yoziladi (admin/ROP). Cheklov: **kuniga 20 ta / foydalanuvchi** (Toshkent vaqti bo'yicha kun).

Baza (bitta yangi migratsiya `…_ai_advice.sql`, `scripts/db-release-20261203.mjs` `pending` ro'yxatiga qo'shiladi):
- `products.ai_info text` (≤ 4000 belgi) — "AI uchun ma'lumot": nima uchun, qanday ichiladi, kurs, e'tirozlar va javoblar.
- `public.save_product_ai_info(p_product uuid, p_info text)` — faqat admin yoki ROP; security definer, `search_path = ''`.
- `public.ai_usage` (id, user_id, lead_id, created_at, status `pending|ok|failed`, tokens_in, tokens_out). RLS: o'zinikini ko'radi, admin — hammasini; to'g'ridan yozish yo'q.
- `public.ai_take_quota(p_lead uuid) returns jsonb {usage_id, left}` — `can_see_lead` tekshiradi; bugungi `pending|ok` soni ≥ limit bo'lsa `AI_LIMIT: Bugungi 20 ta maslahat tugadi`; aks holda `pending` qator yozadi. Limit `settings.ai_daily_limit` (yo'q bo'lsa 20).
- `public.ai_finish(p_usage uuid, p_ok boolean, p_in int, p_out int)` — faqat o'z qatori; xato bo'lsa `failed` → limitdan ayirilmaydi.

Server (`src/features/ai/`):
- `context.ts` — kontekst yig'ish (sof funksiya, unit test): etap, urinishlar, kelganiga necha kun, manba turi, mahsulot nomi + `ai_info`, oxirgi ~30 hodisa (izoh, etap, qo'ng'iroq natijasi, vazifa), buyurtma summasi. **Maskalash:** mijoz ismi → "Mijoz", har qanday telefon raqami (regex) → "[telefon]", xodim ismlari → "Operator"/"Hamkasb". `customer_profile` umuman o'qilmaydi.
- `provider.ts` — `fetch` bilan OpenAI chat completions (`response_format: json_object`, `max_completion_tokens`, 45 s timeout, temperature yo'q); javob zod bilan tekshiriladi: `{next_step, say: string[], objections: {q, a}[], caution?}`. Kalit yo'q bo'lsa `AI_OFF: AI hali sozlanmagan`.
- `actions.ts` `adviseLead(leadId)`: 1) tranzaksiya: `ai_take_quota` + kontekst o'qish → commit; 2) tranzaksiyasiz OpenAI chaqiruvi; 3) `ai_finish`. Maslahat bazaga saqlanmaydi, logga matn yozilmaydi.
- Tizim ko'rsatmasi: o'zbek (lotin), qisqa; BAD dori emas — davolashni va'da qilmaydi, tashxis qo'ymaydi; jiddiy belgilar bo'lsa shifokorga yo'naltiradi; faqat berilgan mahsulot ma'lumotiga tayanadi.

UI:
- Kartada "AI maslahat" tugmasi ("Keyingi qadam" qatorida, tugma `A`): panelda Keyingi qadam / Nima deyish / E'tirozlarga javob / Ehtiyot bo'ling; "Nusxalash"; qolgan limit ("bugun 17 ta qoldi"). Kalit yo'q bo'lsa tugma o'chiq va sababi yozilgan.
- Sozlamalar → Mahsulotlar: har mahsulotga "AI uchun ma'lumot" matn maydoni.
- `/ai` sahifasi: holat (yoqilgan/yo'q, model nomi), mening bugungi sarfim.

Testlar (avval test): db — limit (20-chi o'tadi, 21-chi `AI_LIMIT`), boshqa operatorning lidi `FORBIDDEN`, `failed` limitni yemaydi, ROP/admin `ai_info` saqlaydi, operator saqlay olmaydi; unit — maskalash (ism, telefonning turli yozilishi), anketa kontekstga tushmasligi, javob sxemasi, kalit yo'q holati (fetch mock); e2e — kalitsiz demo'da tugma o'chiq, Sozlamada `ai_info` saqlanadi.

Ochiq savol (keyin): operatorlar izohga sog'liq haqida yozsa, u ham AI'ga ketadi (izoh anketa emas) — kerak bo'lsa izohdagi sog'liq so'zlarini ham yashirish.

## 17. BAD CRM — amoCRM'dan yaxshiroq (2026-12-18)

Maqsad (Muzaffar, 2026-12-18): faqat BAD (naqd to'lov, COD) sotuvi uchun qurilgan, shu biznesda amoCRM'dan har jihatdan yaxshiroq CRM. Har kuni 1–2 band, har biri to'liq: shu yerda qoida, avval test, keyin kod, isbot.

Muzaffar javoblari (2026-12-18):
- Birinchi yo'nalish — **COD yetkazish va vykup** (mijoz olib qolgani).
- Kurs muddati mahsulotga qarab har xil: admin har mahsulotga "1 dona necha kun" yozadi (standart 30).
- Operator oyligi: hisobotlarda **tasdiqlangan va yetkazilgan summa yonma-yon**; oylik o'zi hozircha tasdiqlangan summadan (Muzaffar keyin hal qiladi).
- Yetkazish — kompaniyaning **o'z kuryerlari** (BTS/Yandex hozircha yo'q).
- Qo'ng'iroq yozuvlari, Telegram/WhatsApp chat — keyin.

### B1 COD yetkazish va vykup (o'z kuryerlari)

| # | Band | Qoida | Holat |
|---|---|---|---|
| B1.1 | Kuryerlar va yetkazish holati (kim bosishi va nomlari B1.4 bilan o'zgardi) | Admin Sozlamalarda kuryer qo'shadi (ism, telefon `+998…`, faol). Zakazdan keyin holatlar: *Kuryerga berilmagan* → **Kuryerga berildi** (kuryer + yetkazish sanasi, bugundan oldin emas) → **Yetkazildi (pul olindi)** yoki **Qaytdi** (sabab: rad etdi, uyda yo'q, telefon o'chiq, manzil noto'g'ri, fikridan qaytdi, boshqa + izoh). *Kuryerga berilmagan* yoki *Qaytdi* → **Bekor**. *Qaytdi* → qayta **Kuryerga berildi** mumkin. *Yetkazildi* va *Bekor* — yakuniy. Har o'tish `set_order_delivery` funksiyasida (bitta tranzaksiya, eski oynadan yozib bo'lmaydi), kartaning tarixida. Qaytgan buyurtma lid egasiga darhol "Qayta aloqa: buyurtma qaytdi (sabab)" vazifasini beradi. Kartada "Buyurtma" ostida "Yetkazish" bloki | ✅ 2026-12-18 |
| B1.2 | Kuryerning kunlik ro'yxati | Menyu → **Kuryerlar** (ROP o'z xonasini, admin va logistika hammasini ko'radi; logistikada lid kartasiga havola va operator ismi yo'q). Sana (standart bugun, Toshkent) + kuryer (yoki barchasi) bo'yicha ro'yxat: mijoz, to'liq telefon, viloyat + manzil, mahsulot × dona, summa, holat (qaytganda sababi), operator. Kuryerga berilgan, yetkazilgan va qaytgan buyurtmalar; bekor qilingani ro'yxatda yo'q. Har kuryer alohida guruh, o'z jami bilan; yuqorida butun filtr bo'yicha jami: buyurtmalar soni, olinadigan pul, yetkazildi (soni, summasi), yo'lda/qaytdi. Raqamlar `v_courier_day` view'idan (chaqiruvchining RLS'i). **Chop etish**: menyu, filtr va tugmalarsiz, "Imzo / izoh" ustuni bilan | ✅ 2026-12-19 |
| B1.3 | Vykup hisobotlari | Analitika → **Yetkazish va vykup** (davr va manba/mahsulot filtri sahifaniki). Hisobga davrda tasdiqlangan buyurtmalar kiradi (Toshkent sanasi; buyurtmaning o'zi bekor qilingani kirmaydi). *Kuryerga berildi* = kamida bir marta kuryerga berilgan; *Yetkazildi* = hozir "Yetkazildi"; *Qaytdi* = berilgan, hozir "Qaytdi" yoki qaytgandan keyin "Bekor"; *Yo'lda* = hozir kuryerda; berildi = yetkazildi + qaytdi + yo'lda. Atkazdan keyin operator qayta yuborgan zakaz kuryer uni yana olguncha *Qaytdi* bo'lib turadi (2026-12-27). **Vykup % = yetkazildi ÷ kuryerga berildi.** Yuqorida: vykup %, tasdiqlangan summa, yetkazilgan summa (tasdiqlangandan %), yo'lda / yuborilmagan / qaytdi. Kesim tugmalari: Operator (buyurtmani tasdiqlagan), Mahsulot, Manba, Viloyat, Kuryer; har jadvalda tasdiqlangan va yetkazilgan summa yonma-yon va "Jami" qatori (butun filtr). Operator kesimida oylik ikkala asosda: "Oylik (tasdiqlangan)" va "Oylik (yetkazilgan)" (4.5 formulasi, tanlangan davr uchun); to'lov hozircha tasdiqlangandan. Raqamlar `v_order_outcomes` view'i va `buyout_report()` funksiyasidan (chaqiruvchining RLS'i: operator — o'zini, ROP — xonasini, admin — hammasini). Dashboard'dagi demo soxta natijalar olib tashlandi: endi haqiqiy yetkazish holati; demo ma'lumotda eski buyurtmalarga haqiqiy holatlar yozilgan | ✅ 2026-12-20 |

#### B1.4 Zakaz yo'li: ROP tasdig'i, logistika, Uspeshka — ✅ 2026-12-26

Muzaffar tasdiqladi (2026-12-25): zakaz ROP tasdiqlagandan keyin oylik, reja va reytingga kiradi, sanasi zakaz urilgan kun; bitta logistika roli hamma xona uchun, u yo'q paytda admin; logistika faqat zakaz, ism, telefon va manzilni ko'radi; bir qismini olgan mijoz ham Uspeshka.

**Yo'l.** *ROP tasdig'i kutilmoqda* → *Logistikada* → *Kuryerda* → **Uspeshka** yoki **Atkaz**. Yon holatlar: *ROP qaytardi*, *Bekor*.

| Kim | Nima qiladi |
|---|---|
| Operator | Zakaz uradi. Kutayotgan, qaytarilgan yoki Atkaz bo'lgan zakazni tuzatib qayta yuboradi. Boshqa payt zakazni o'zgartira olmaydi |
| ROP (o'z xonasi) | Tasdiqlaydi yoki qaytaradi (manzil, summa, mahsulot, telefon + izoh). Kuryerga berilmagan zakazni tuzatishga qaytaradi yoki bekor qiladi |
| Logistika (hamma xona) | Kuryer va kunni tanlab beradi, natijani belgilaydi: Uspeshka (pul olindimi) yoki Atkaz (sababi bilan) |
| Admin | Hammasini qila oladi. Xato qo'yilgan Uspeshkani faqat u, sababini yozib qaytaradi |

- ROP yoki admin o'zi urgan zakaz darhol tasdiqlangan hisoblanadi. B1.4 dan oldingi zakazlar ham tasdiqlangan.
- ROP qaytarsa, operatorga darhol "ROP zakazni qaytardi: …" vazifasi tushadi; tuzatib yuborilganda yopiladi.
- Atkazdan keyin operatorga "Qayta aloqa" vazifasi tushadi. Zakaz o'zgarmasa, ROPsiz qayta kuryerga beriladi; manzil, summa yoki mahsulot o'zgarsa, yana ROPga boradi.
- Atkazdan keyin operator zakazni qayta yuborsa ham, kuryer uni bir marta olib borgani unutilmaydi (`came_back_at`): vykup hisobotida, kuryer kesimida va "Oldindan to'lov oling" maslahatida (B4.3) qaytgan bo'lib sanaladi. Tuzatilgani ROP tasdig'ini kutayotganda safari sanaladi, summasi esa yo'q (oylikdagidek). ✅ 2026-12-27
- Zakaz bekor qilinsa, "ROP zakazni qaytardi" vazifasi ham yopiladi; Atkazdan keyingi "Qayta aloqa" vazifasi qoladi. ✅ 2026-12-27
- Uspeshkada olingan dona va pul yoziladi. Yetkazilgan pul, LTV va vykup hisobotlari olingan puldan, kurs kunlari olingan donadan; oylik va reja tasdiqlangan summadan.
- Zakaz kuryerda yoki Uspeshka bo'lsa, lid bosqichi o'zgarmaydi. Kuryerdagi Atkaz va telefondagi Atkaz hisobotlarda alohida.
- **Ekranlar:** mijoz kartasida bosqichlar ostidagi "Zakaz yo'li" qatori (tugma faqat navbati kelganga); **Tasdiqlash** — ROP ro'yxati, eskisi tepada, soni menyuda; **Zakazlar** — logistika sahifasi (kuryerga berish kerak, kuryerda, oxirgi 30 kun natijasi), telefonda ham; doskada **Uspeshka** ustuni, unga sudrab bo'lmaydi.
- Logistikaga lidlar, vazifalar, analitika, eksport, suhbat va anketa yopiq: bazada `require_user()` uni o'tkazmaydi, ma'lumot faqat `logistics_orders` va `logistics_courier_day`dan keladi. Raqam nusxalansa, tarixga yoziladi.
- Qoidalar: `review_order`, `update_order`, `set_order_delivery`; hisob `v_orders`, `plan_status`, `home_summary`, `rating` ichida.

Eslatma: ochiq PR #30 (`preview/ajr-delivery-workspace`, 2026-12-03) ham yetkazish holatini qo'shgan, lekin unda kuryer, sana va sabablar ro'yxati yo'q, migratsiya nomi `main`dagi `20261209000000_note_templates.sql` bilan bir vaqtga to'g'ri keladi va `main` bilan to'qnashuvi bor. B1.1 uning o'rnini bosadi.

#### B1.5 Buyurtmalar bo'limi va doskada 1 kun — ✅ 2026-12-26

Muzaffar kelishdi (2026-12-26): zakazdan keyingi bosqichlar lid doskasining tepasida alohida voronka bo'lmaydi, alohida **Buyurtmalar** bo'limida ko'rinadi.

- **Menyu → Buyurtmalar** (operator — o'z zakazlari, ROP — xonasiniki, admin — hammasi; logistika o'z "Zakazlar" sahifasida qoladi). Davr standart shu oy, zakaz urilgan kun bo'yicha (Toshkent); "Bugun / 7 kun / Shu oy / 30 kun" yoki o'z sanalari. Qidiruv: mijoz yoki telefon; ROP va adminda operator filtri.
- Yuqorida butun filtr bo'yicha: Jami zakaz, Uspeshka (olingan pul, %), Atkaz (%), Jarayonda (yo'lda). Tablar: Hammasi, ROP tasdig'ida (qaytarilgani ham), Logistikada, Kuryerda, Uspeshka, Atkaz (bekor qilingani ham); har zakaz bitta tabda.
- Har zakaz qatorida: kun, mijoz va telefon, mahsulot × dona, summa (Uspeshkada olingani), operator va xona, holat. Bossangiz zakaz yo'li ochiladi: kim, qachon, kuryer, yetkazish kuni, ROP va Atkaz sababi, manzil, izoh, karta havolasi.
- **Doska:** Uspeshka yoki Atkaz belgilangan zakaz "Zakaz" ustunida 24 soat turadi (kartada holati yozilgan, ustiga olib borilsa qachon o'tishi), keyin o'zi **Uspeshka** yoki **Atkaz** ustuniga o'tadi. Lid bosqichi "Zakaz"ligicha qoladi, shuning uchun Atkazdan keyin qayta kuryerga berish (B1.4) ishlayveradi; "Qayta aloqa"ga o'tmaydi. Qoida bitta joyda: `v_leads.lane`.
- **Atkaz xabari:** kuryer Atkaz belgilasa, operatorga (ROPga — xonasidagisi) "Xabarlar"da: mijoz, mahsulot × dona, summa, sabab, kuryer; 3 kun turadi, "Hammasi o'qildi"gacha yangi. B1.4 dagi "Qayta aloqa: buyurtma qaytdi" vazifasi ham qoladi.
- **Bosh ekran:** "Zakazlar qayerda" kartasi (U40; oldin pastdagi "Buyurtmalar" qatori) — shu oy (sanani o'zgartirsa bo'ladi): hamma zakazlar, Uspeshka, Yo'lda, Atkaz; bosilsa Buyurtmalar bo'limi ochiladi.
- Ma'lumot `v_order_list` view'idan (chaqiruvchining RLS'i).

### B2 Kurs va qayta sotuv

| # | Band | Qoida | Holat |
|---|---|---|---|
| B2.1 | Kurs kunlari va kuzatuv qo'ng'iroqlari | Admin Sozlamalar → Mahsulotlar'da har mahsulotga **"1 dona, kun"** yozadi (1–365, standart 30; bir dona necha kunga yetadi). Buyurtma **Yetkazildi** bo'lganda (`set_order_delivery`, o'sha tranzaksiyada): **kurs tugashi** = yetkazilgan kun (Toshkent) + eng uzun qator (dona × kun; bir nechta mahsulot yonma-yon ichiladi deb olinadi) — buyurtmada saqlanadi, keyin mahsulot kuni o'zgarsa ham surilmaydi. Lid egasiga (egasi yo'q bo'lsa — belgilagan odamga) 2 ta vazifa: **"Natija qo'ng'irog'i: foyda bormi, shikoyat bormi"** — 3 kundan keyin, va **"Qayta sotuv: kurs DD.MM.YYYY da tugaydi"** — kurs tugashidan 5 kun oldin (natija qo'ng'irog'idan oldin emas: eng erta yetkazilgandan 4 kun keyin); ikkalasi soat 10:00 da. Qaytgan/bekor buyurtmaga kurs va bu vazifalar yo'q. Kartada "Yetkazish" blokida "Kurs tugashi: sana", tarixda "kurs … gacha". Reliz oldidan yetkazilgan buyurtmalarga kurs tugashi yoziladi (vazifalar orqaga yaratilmaydi) | ✅ 2026-12-21 |
| B2.2 | Qayta xarid % va mijoz LTV | *Xarid* = tasdiqlangan va **Yetkazildi** (pul olingan) buyurtma; qaytgan, bekor va hali yetkazilmagani kirmaydi. **LTV** = mijoz hamma vaqtda to'lagan jami pul. Analitika → **Qayta xarid va LTV** (davr — yetkazilgan kun, Toshkent; manba/mahsulot filtri sahifaniki): *Xaridorlar* = davrda kamida bitta xaridi bor mijozlar; *Oldin ham olgan* = shu xaridi birinchisi bo'lmaganlar (oldingisi istalgan sanada, istalgan mahsulot); **Qayta xarid % = oldin ham olgan ÷ xaridorlar**; qayta xarid summasi; o'rtacha LTV (shu xaridorlarning bugungacha hamma xaridi). Kesim: Operator, Mahsulot, Manba, Viloyat; bitta mijoz ikki qatorda bo'lishi mumkin, "Jami"da bir marta sanaladi. Kartada "Buyurtma" blokida "Mijoz olgan: N marta · jami to'lagan …"; Eski xaridorlar ro'yxatida "Olgan" va "Jami to'lagan" ustunlari. Raqamlar `v_customer_value` view'i va `repeat_report()` funksiyasidan (chaqiruvchining RLS'i: operator faqat o'z lidlaridagi xaridlarni ko'radi va sanaydi). `leads.customer_id` indeksi qo'shildi: mijoz kartasi ko'p ma'lumotda ham tez ochiladi | ✅ 2026-12-22 |
| B2.3 | Narx jadvali avtomatik | Uch xil narx (4.6): **Standard, Lead, Baza**. Buyurtma oynasida narx turi o'zi tanlanadi (Lidlar — Lead, Baza bo'limi — Baza), operator almashtirishi mumkin. Soni tanlansa, jami summa jadvaldan chiqadi. Har xil mahsulotlar donasi **birga** sanaladi (2 Men + 2 Women = 4 dona; Muzaffar tasdiqladi, 2026-12-26), summa mahsulotlar orasida bo'linadi. **Qo'lda yozish:** operator har mahsulot narxini yoki jami summani o'zi yozadi. Jadvaldan arzon summa taqiqlanmaydi: ROP "Tasdiqlash"da va kartada narx turi va farqni ko'radi ("Lead narxidan 100 000 so'm arzon"); mijoz bo'limiga xos bo'lmagan tur tanlansa, bu ham yoziladi ("Baza narxi (odatda Lead)"). Farqni baza hisoblaydi va zakazda saqlaydi (`price_format`, `table_total`): keyin jadval o'zgarsa ham eski zakaz o'zgarmaydi. Mahsulot, soni yoki narx turi o'zgarib, zakaz yana ROPga borsagina qayta hisoblanadi; Atkazdan keyin o'zgarishsiz qayta yuborilsa, ROP ko'rgan farq saqlanadi. Admin Sozlamalar → **Narxlar**'da jadvalni o'zgartiradi (`admin_set_prices`); soni ko'paysa, jami kamaymaydi, 2 dona esa eng arzon 1 donadan arzon bo'lmaydi. **Birinchi buyurtma** (Muzaffar, 2026-12-26): Baza bo'limidagi zakazda mijozning oldin tasdiqlangan (qaytmagan, bekor bo'lmagan) zakazi bo'lmasa, ROP "Tasdiqlash"da va kartada "CRM'da birinchi buyurtma" yozuvini ko'radi (`first_baza_order`, hamma xona bo'yicha). Taqiqlanmaydi: eski xaridor CRM'dan oldin olgan bo'lishi mumkin | ✅ 2026-12-26 |
| B2.4 | Natija qo'ng'irog'ining javobi | "Natija qo'ng'irog'i" vazifasi (B2.1) endi javobsiz yopilmaydi. Vazifalarda ham, kartada ham operator bittasini tanlaydi: **Foyda bor**, **Hali bilinmadi**, **Shikoyat bor** (nimadan shikoyat — majburiy, ≤ 500 belgi) yoki **Ko'tarmadi**. *Ko'tarmadi* — ertaga soat 10:00 da yana; uchinchisidan keyin vazifa yopiladi, javob yozilmaydi. *Shikoyat* — xona ROP'iga darhol "Shikoyat: mijoz bilan gaplashing" vazifasi tushadi (ROP o'zi yozgan bo'lsa — yo'q; xonada ROP bo'lmasa — adminga). Admin Uspeshkani qaytarsa, oldingi javob yangi yetkazishga o'tmaydi. Mijoz so'zi sog'liq haqida bo'lishi mumkin: faqat `course_results` jadvalida, kartada "Zakazlar"da va hisobotda ko'rinadi; tarix, eksport va logga tushmaydi. Analitika → Batafsil → **"Natija qo'ng'irog'i: foyda va shikoyat"** (davr — yetkazilgan kun): yetkazilgan, javob yozilgan, foyda bor, hali bilinmadi, shikoyat; **Foyda bor % = foyda bor ÷ javob yozilgan**; kesim — Operator, Mahsulot; pastida oxirgi 10 ta shikoyat. Baza: `save_course_result()`, `course_report()` (chaqiruvchining RLS'i), `v_course_tasks` | ✅ 2026-12-28 |
| B2.5 | "Qayta sotuv" vazifasidan yangi sotuv | Shu vazifaning o'zida **"Qayta sotuvni boshlash"**: mijozga Bazada yangi karta ochiladi (ochiq kartasi bo'lsa — o'sha), mahsuloti o'sha-o'sha, vazifa yopiladi va yangi karta ko'rinadi — bitta tranzaksiyada (`start_resale()`). Mijoz hozir olmasa — "Hozir olmaydi": vazifa yopiladi, karta ochilmaydi. Mijozning ochiq Baza kartasi boshqa operatorda bo'lsa, xato chiqadi va vazifa ochiq qoladi | ✅ 2026-12-28 |

### B3 Sifatli sotuv

| # | Band | Qoida | Holat |
|---|---|---|---|
| B3.1 | Anketa ogohlantirishlari | Admin Sozlamalar → **Ehtiyot qoidalari**'da har mahsulotga yozadi: homilador/emizikli bo'lsa, surunkali kasalligi bo'lsa, allergiyasi bo'lsa nima deyiladi (har biri ≤ 300 belgi), yosh chegarasi (dan/gacha, 0–120) va izohi; hammasi bo'sh bo'lsa qoida o'chadi. `lead_cautions()` funksiyasi mijoz anketasini qoidalar bilan solishtiradi. **"Ehtiyot bo'ling"**: anketada homiladorlik, surunkali kasallik yoki allergiyaga "yo'q"dan boshqa javob yozilgan (noaniq javob ham ogohlantiradi; "yo'q, lekin…" — "yo'q" emas) yoki yosh chegaradan tashqarida. Mahsulotga qoida yozilmagan bo'lsa: "Qoida yozilmagan. Avval shifokor bilan maslahatlashsin". **"Mijozdan so'rang"** (faqat ochiq lidda): mahsulotda qoida bor, anketada javob yo'q (erkakdan homiladorlik so'ralmaydi). Kartada telefon ostida — lid mahsuloti yoki buyurtmadagi mahsulotlar bo'yicha; zakaz oynasida — tanlangan mahsulotlar bo'yicha. Faqat ogohlantiradi, zakazni **to'xtatmaydi**. Sog'liq javobi tarix, eksport va logga tushmaydi; faqat lidni ko'ra oladigan xodim ko'radi | ✅ 2026-12-23 |
| B3.2 | Taqiqlangan va'dalar | Admin Sozlamalar → **Taqiqlangan va'dalar**'da ro'yxat yuritadi (≤ 100 ta): so'z yoki ibora (2–60 belgi, takrorlanmaydi), operatorga maslahat (≤ 200), ruxsat berilgan iboralar (≤ 300, vergul bilan). Boshida 3 ta: "davola", "100% kafolat", "dori". Oxirgi so'zning boshi yetarli: "davola" → "davolaydi", "davolash". Katta-kichik harf, apostrof turi, kirill/lotin va "%"/"foiz" farqi yo'q. Ruxsat berilgan ibora ogohlantirmaydi ("dori emas", "dorixona", "davolanyapti"). Yozayotgan paytda chiqadi: kartadagi izoh va vazifa matni, vazifani yopish izohi, etap oynasidagi izoh, buyurtmadagi kuryerga izoh; admin yozayotganda — e'tiroz javobi va kasallik skripti. Faqat ogohlantiradi: saqlashni **to'xtatmaydi**, hech qayerga yozilmaydi. | ✅ 2026-12-24 |
| B3.3 | E'tirozlar kutubxonasi | Admin Sozlamalar → **E'tirozlar va javoblar**'da yozadi: mijoz nima deydi (≤ 200 belgi), nima deb javob beriladi (≤ 1000), qaysi mahsulotga (yoki "Hamma mahsulotlar"), tartib raqami; bitta mahsulotga ≤ 50 ta. Ochiq lid kartasida "Kasallik skriptlari" bo'limidagi "Qo'ng'iroqda" panelida **"E'tirozlarga javob"** (savol bosilsa javobi ochiladi): avval lid mahsulotiniki, keyin umumiylari; boshqa mahsulotniki chiqmaydi, mahsulot tanlanmagan bo'lsa faqat umumiylari. Hech narsa yozilmagan yoki lid yopilgan bo'lsa blok yo'q. Hamma xodim o'qiydi, faqat admin yozadi | ✅ 2026-12-24 |
| B3.4 | Qo'ng'iroq skripti | Mahsulot bo'yicha skript, kartada ko'rinadi. Kasallik bo'yicha skriptlar bor (U31, 2026-12-24); mahsulot bo'yicha alohida skript ham kerakmi — Muzaffar javobi kutilmoqda | ☐ |
| B3.5 | AI maslahat | V6 reja (16-bo'lim). **Muzaffar javobi kutilmoqda:** operator izohida mijoz sog'lig'i yozilgan bo'lsa, u OpenAI'ga yuborilsinmi yoki yashirilsinmi; `OPENAI_API_KEY` ham kerak | ☐ |

### B4 Marketing va boshqaruv

| # | Band | Qoida | Holat |
|---|---|---|---|
| B4.1 | Reklama xarajati va haqiqiy CPA | Menyu → **Reklama**: admin yozadi va ko'radi, ROP faqat ko'radi (Muzaffar, 2026-12-25), operatorga ochilmaydi. Xarajat xonalarga bo'linmaydi, shuning uchun hisobot ikkalasiga ham butun kompaniya bo'yicha. **Yozish:** manba + sana (yoki 92 kungacha davr: summa kunlarga teng bo'linadi) + summa, so'mda (0 — "o'sha kuni reklama yo'q"); kelajak sana mumkin emas. Yozilgan kun ustidan faqat "Almashtirish" bosilganda yoziladi; o'chirish — ikki bosishda. **Hisobot** (davr — lid kelgan kun, Toshkent): shu davrda kelgan lidlar **bugungacha** nimaga aylandi; "Baza"dagi qayta qo'ng'iroqlar kirmaydi. Lid narxi = xarajat ÷ lid; zakaz narxi = xarajat ÷ tasdiqlangan; **yetkazilgan zakaz narxi** = xarajat ÷ yetkazilgan; **ROMI** = (yetkazilgan summa − xarajat) ÷ xarajat, mahsulot tannarxisiz. "Reklama jami" — faqat xarajati bor manbalar (bepul manba reklamani arzon ko'rsatmasin); "Hamma manbalar"da narx chiqmaydi. "Yozilgan kun" davrdan kam bo'lsa sariq: xarajat to'liq kiritilmagan, narxlar haqiqiydan past. Baza: `ad_spend`, `save_ad_spend()`, `delete_ad_spend()`, `ad_report()` | ✅ 2026-12-25 |
| B4.2 | Birinchi qo'ng'iroq SLA | Yangi lidga **15 ish daqiqasida** qo'ng'iroq. Ish vaqti (Muzaffar, 2026-12-25): 2 smena, **09:00–21:00**, Toshkent; xonaning ish kunlari ("Xona"da belgilanadi, standart — yakshanba dam). 20:50 da kelgan lidga muddat — ertasi ish kuni 09:05, kechasi kelganiga — 09:15. Analitika → **"Birinchi qo'ng'iroq: 15 daqiqada"**: vaqtida / kechikdi / vaqti bor, operator bo'yicha (lid hozir kimda bo'lsa) va "Jami"; % = vaqtida ÷ (vaqtida + kechikdi). Qo'ng'iroq vaqti — telefoniya yuborgan haqiqiy boshlanish; telefoniya bo'lmasa, operator birinchi natijani yozgan payt. Kirmaydi: "Baza", Excel import, qo'ng'iroqsiz yopilgan lid (dubl). **"Xabarlar"** ichida qizil belgili qator: "N ta yangi lidga 15 daqiqada qo'ng'iroq qilinmagan". Baza: `first_call_deadline()`, `v_first_call`, `first_call_report()` (chaqiruvchining RLS'i) | ✅ 2026-12-25 |
| B4.3 | Ko'p qaytargan mijoz | Muzaffar (2026-12-25): **3 ta** qaytgan buyurtmadan keyin oldindan to'lov olish **tavsiya qilinadi**. Kartada ("Savdo") va zakaz oynasida: "N ta buyurtmasi qaytgan. Oldindan to'lov oling." Faqat maslahat: zakaz to'xtatilmaydi, ROP tasdig'i yo'q. Mijozning hamma buyurtmalari sanaladi, qaysi operator sotganidan qat'i nazar; qaytgan = vykup hisobotidagidek (kuryerga berilib, hozir "Qaytdi" yoki shundan keyin "Bekor"). Baza: `prepay_advice()` | ✅ 2026-12-25 |
| B4.4 | Lid taqsimlash: usulni ROP tanlaydi | Muzaffar (2026-12-25): lidlar har xonaga alohida targetdan keladi; ROP o'z panelida usulni tanlaydi — qo'lda, avtomatik yoki samaradorlikka qarab. Reklama manbasini xonaga admin bog'laydi. Qoida va chekka holatlar — **18.4** | ✅ 2026-12-25 |
| B4.5 | Dubl va spamdan himoya | (1) Bir ariza ikki marta yuborilsa, ikkinchisi hisobga olinmaydi; (2) "Spam" bo'lgan raqam qayta kelsa, lid izoh bilan ochilib, yangi operatorga tushadi (Muzaffar, 2026-12-25). Qoida va chekka holatlar — **18.5** | ✅ 2026-12-25 |
| B4.6 | Xarajatni Excel'dan yuklash | Reklama sahifasida adminga **"Excel'dan yuklash"**. Fayl (.xlsx): **Sana, Manba, Summa** (so'm), bir qator — bir manbaning bir kuni; shablon shu yerdan olinadi, manbalar ro'yxatdan tanlanadi, namuna qator yo'q (unutib qoldirilsa, soxta xarajat bo'lib tushardi). Avval **"Tekshirish"** — hech narsa yozilmaydi: nechta kun qo'shiladi, nechtasi almashadi, nechtasi o'zgarmagan, jami summa. Keyin "Yuklash". Bitta xato bo'lsa ham **hech narsa yozilmaydi**: qaysi qatorda nima noto'g'ri ekani ko'rinadi. Xato: manba topilmadi, sana yo'q, noto'g'ri yoki kelajakda, summa yo'q yoki noto'g'ri, bitta manba va kun faylda ikki marta, sana yoki summa katagi birlashtirilgan, katak dollar formatida. Ikkita summa ustuni yoki "Summa ($)" bo'lgan fayl qabul qilinmaydi. Summasi bir xil kun qayta yuklansa — o'zgarmagan (oy davomida to'ldirib boriladigan faylni qayta yuklasa bo'ladi); boshqa summa yozilgan kun faqat "Almashtirib yuklash" bosilganda yoziladi. O'chirilgan manbaning eski xarajati ham yuklanadi. Bir faylda 3000 qatorgacha. Dollardagi hisobot avval so'mga o'tkaziladi. Baza: `import_ad_spend()` | ✅ 2026-12-29 |

### B5 Qolgan amoCRM darajasidagi imkoniyatlar
Telegram/Instagram chatlari, qo'ng'iroq yozuvlari — Muzaffar xizmatlarni bergach. ☐

## 18. Poydevor — 100+ operatorga tayyorlash (2026-12-25)

Muzaffar tasdiqlagan tartib: 18.1 tezlik → 18.2 server → 18.3 arizalar jurnali. Lid taqsimlash (18.4, B4.4) Muzaffar so'roviga ko'ra 18.2 dan oldin qilinadi. Har biri alohida bo'lak.

### 18.1 Tezlik — ruxsat so'rovda bir marta tekshiriladi — ✅ 2026-12-25

- **Muammo:** "bu xodim shu qatorni ko'ra oladimi" tekshiruvi (RLS) har qatorda qayta chaqirilardi. 100 operator va 60 000 soxta lidda operator doskasining asosiy so'rovi 5,1 s, ROP va adminda 3 s da ham tugamadi.
- **Qoida:** policy ichida `current_app_role()`, `current_room_id()`, `auth.uid()` faqat `(select …)` ichida yoziladi — Postgres uni so'rovga bir marta hisoblaydi. Rol "ha/yo'q" shaklida so'raladi: `(select current_app_role() = 'admin')`; aks holda Postgres "adminga deyarli hech narsa ko'rinmaydi" deb o'ylab, har vazifani har lid bilan solishtiradi. `can_see_lead()` policy'da ishlatilmaydi: lidga tegishli jadval (`customers`, `orders`, `lead_events`…) `exists (select 1 from public.leads …)` deb so'raydi, ruxsatni `leads`ning o'z policy'si hal qiladi.
- **JIT o'chiq** (`asUser`): Postgres qisqa so'rovni ham avval kompilyatsiya qilib, ~250 ms yo'qotardi.
- **O'zgarmaydi:** ekranlar va kim nimani ko'rishi (operator — o'z lidi, ROP — xonasi, admin — hammasi, chaqirilgan hamkasb — bitta karta). Yagona nazariy farq: admin birorta lidi yo'q mijozni ham ko'radi (ilovada bunday mijoz paydo bo'lmaydi).
- **Diqqat:** `leads`ga qo'shilgan har yangi o'qish policy'si o'sha lidning mijozi, buyurtmasi va anketasini ham ochadi.
- **Natija** (100 operator, 60 000 soxta lid, mahalliy Postgres 16; doskaning asosiy so'rovi):

| Rol | Oldin | Keyin |
|---|---|---|
| Operator | 5,1 s | 0,1 s |
| ROP | 3 s da tugamadi | 0,2 s |
| Admin | 3 s da tugamadi | 0,7 s |

- **Yo'l tanlovi:** (a) policy'larni tuzatish — tanlandi: bitta migratsiya, ekran o'zgarmaydi; (b) ruxsatni server kodida tekshirish — rad: himoya bazadan chiqib ketadi; (c) hisoblarni oldindan saqlab qo'yish — hozir ortiqcha: eskirgan raqam xavfi bor.
- **Baza:** `20261225040000_fast_access_checks.sql` (faqat policy; jadval va ma'lumotga tegmaydi).
- **Tekshirish:** `tests/load/many-leads.test.ts` (`npm run test:load`, CI'da ham): ko'p lidda har ekran so'rovi ruxsatni sanoqli marta tekshiradi. `tests/db/access.test.ts`: har rol ko'radigan qatorlar va policy yozilish qoidasi.

### 18.2 Server — (1) ✅ 2026-12-25 · (2) ☐

**(1) O'rnatish ishlaydi — ✅.** `docs/deploy.md`dagi har buyruq haqiqiy Docker'da bajarib ko'rildi va tuzatildi:

- `db-migrate` va `create-user` nusxada yiqilardi: `postgres` va `bcryptjs` kirmagan edi.
- Hujjatdagi parol buyrug'i ba'zan `/` belgili parol berardi va ilova bazaga ulanmasdi (200 ta sinovdan 77 tasi). Endi parol faqat harf va raqamdan.
- Yangilashda migratsiya yangi koddan **oldin** qo'llanadi, undan oldin zaxira olinadi. Zaxiradan bo'sh serverga tiklash tekshirildi.
- Parollar va zaxira nusxalar Docker yig'ishiga ham, repoga ham tushmaydi.
- `scripts/check-image.sh` shularni boshidan oxirigacha bajaradi, CI har PR'da ishlatadi.

**(2) Jonli bazani ko'chirish — ☐.** Haqiqiy mijoz ma'lumoti O'zbekistondagi serverda turishi kerak, jonli baza esa hozir Frankfurtda. Skript va qadamlar tayyor (`docs/deploy.md` 9), Muzaffardan server, domen va ko'chirish vaqti kerak.

### 18.3 Arizalar jurnali — ✅ 2026-12-25

**Muammo:** telefoni xato ariza rad etilardi va hech qayerga yozilmasdi: mijoz yo'qolardi.

**Qoida** (ekran: "Arizalar", admin va ROP)

- Lid ochilmagan ariza saqlanadi: telefon topilmadi, bo'sh keldi, noto'g'ri yozilgan yoki CRM ichki xatosi. Yuboruvchi baribir xato oladi (Zapier'da ko'rinadi). Telefoni xato ariza Telegram'dan kelsa, saqlangach xato qaytarilmaydi: aks holda Telegram uni qayta-qayta yuboradi.
- Admin hammasini, ROP o'z xonasi manbalaridan kelganini ko'radi. Menyuda "Arizalar" yonida ochiq xatolar soni turadi. Operator ko'rmaydi.
- **Lid ochish:** telefon (va ism) to'g'rilanadi, ariza webhook'dan kelgandek ishlanadi: takror tekshiruvi, "Oldin Spam bo'lgan" izohi, xonaning taqsimlash usuli. **Keraksiz:** ro'yxatdan olinadi.
- Shu arizaning o'zi keyin to'g'ri kelsa (forma tuzatilib, qayta yuborilsa), xatosi o'zi yopiladi. Faqat shubha bo'lmaganda: xato arizada bitta telefon bor, u hozir kelgan telefon va shu manbada bunday ochiq ariza bitta; yoki unda telefon umuman yo'q, ariza raqami bir xil va u ham bitta. Aks holda ochiq qoladi: ro'yxatdagi ortiqcha qator yo'qolgan mijozdan yaxshi.
- Telegram botga raqam matn qilib (yoki rasm tagiga) yozilsa, u ham ariza: "Arizalar"da kutadi. Raqamsiz xabar ("/start", savol, rasm, tugma) ariza emas.
- Bir xil xato ariza qayta kelsa, yangi qator ochilmaydi, soni oshadi. Bitta manbada ko'pi bilan 1000 ta ochiq xato saqlanadi (forma tokeni ochiq turadi, uni suiiste'mol qilish mumkin); to'lsa, yangisi saqlanmaydi, yuboruvchi xato oladi (Telegram'ga xato qaytarilmaydi, aks holda uning navbati to'xtaydi) va "Arizalar"da ogohlantirish chiqadi. Shunday hujum bo'lsa: Sozlamalarda manbaning tokeni yangilanadi. Hammasini birdan yopish tugmasi hozircha yo'q.
- **Maxfiylik:** notanish maydonlardan faqat telefon raqami saqlanadi (O'zbekiston raqami yoki `+` bilan boshlangani), telefon maydoni topilmaganda esa maydonlar nomi ham. Boshqa javoblar (kasallik haqida bo'lishi mumkin) saqlanmaydi. Xato yopilganda ism, telefon, izoh va ariza raqami o'chiriladi, faqat sana, manba, natija va kim yopgani qoladi.
- Pastda oxirgi 50 ta qabul qilingan ariza: vaqti, manba, telefon va necha marta takror yuborilgani (18.5). ROP o'z xonasi manbasiga kelgan telefonni ko'radi, mijoz kartasi boshqa xonada bo'lsa ham; kimniki ekani aytilmaydi.

**Yo'l tanlovi:** (a) faqat xatoni yozish — tanlandi: qabul qilingan ariza lidning o'zida va 18.5 jadvalida bor; (b) har arizani ishlashdan oldin yozish — rad: har lidga ortiqcha yozuv, baza ishlamasa u ham yozilmaydi, yuboruvchi esa xato olib qayta yuboradi.

**Telefon topilmasa xato qaytariladi — ✅ 2026-12-25** (Muzaffar tasdiqladi). Telefon maydonining nomi notanish (masalan, `telefon_raqamingiz`) yoki bo'sh bo'lsa, CRM `422` va kelgan maydonlar nomini qaytaradi (javoblarini emas): Zapier buni xato deb ko'rsatadi. Ilgari bunday ariza "ulanish sinovi" deb olinib, izsiz yo'qolardi. JSON noto'g'ri sarlavha (`Content-Type`) bilan kelsa ham o'qiladi: ilgari u ham "sinov" bo'lib yo'qolardi. Ma'lumotsiz so'rov hali ham sinov hisoblanadi. Telegram botining oddiy xabarlari (`/start`) ham xato olmaydi: aks holda Telegram ularni qayta-qayta yuboradi.

**Keyingi bosqich (hozir qilinmaydi):** har arizaning zaxira nusxasini Telegram'ga yuborish (Muzaffar, 2026-12-25).

### 18.4 Lid taqsimlash (B4.4) — ✅ 2026-12-25

Tasdiq: Muzaffar, 2026-12-25 ("hamma zakazlar jami").

**Qayerda.** "Sozlamalar" faqat adminga ochiq, shuning uchun usul ROP'ning **Xona** sahifasida; admin har xonaniki uchun ham o'zgartira oladi. Manbani xonaga bog'lash — admin, "Sozlamalar → Lid manbalari".

**Usullar** (har xona o'zi uchun):

| Usul | Yangi lid |
|---|---|
| Qo'lda | "Biriktirilmagan"da turadi, ROP beradi |
| Avtomatik | Bugun eng kam yangi lid olgan operatorga darhol o'tadi |
| Samaradorlikka qarab | Operator bir martada N ta (standart 4) lid oladi. Shu lidlar berilgandan keyingi zakazlari jami S so'mga (standart 2 500 000) yetsa, yana N ta oladi |

- **Tanlanmagan xona** avvalgidek (D2): bitta operator bo'lsa — lid unga, ko'p bo'lsa — qo'lda. O'zi hech narsa o'zgarmaydi.
- **Zakaz summasi:** operator o'zi rasmiylashtirgan, ROP tasdiqlagan (B1.4), bekor qilinmagan zakazlar, yangi lid va Baza birga ("Mening rejam" bilan bir xil hisob). Ortig'i keyingi safarga o'tmaydi.
- **Olingan lid:** operatorga birinchi marta berilgan yangi lid — avtomatik ham, ROP qo'li bilan ham. Operator o'zi kiritgan lid, Baza kartasi va boshqa operatordan o'tkazilgan eski lid sanalmaydi. ROP lidni qaytarib olsa, sanoqdan chiqadi.
- **Hech kim yetmagan bo'lsa** lid kutadi: ROP qo'lda beradi yoki kimdir summaga yetgan zahoti (yoki ROP raqamni o'zgartirganda) eng eskisi birinchi bo'lib o'zi o'tadi.
- Usul **yangi** lidlarga tegishli: usul tanlanguncha biriktirilmay turgan lidlarni ROP o'zi beradi. Usul almashtirilsa, hisob noldan boshlanadi; faqat raqam o'zgarsa — davom etadi.
- Excel import ham shu qoidada, faqat ochiq lidlar; fayldagi eski sana navbatga ta'sir qilmaydi (`leads.received_at` — CRM'ga tushgan vaqt). Yopilgan lid biriktirilmaydi.
- Har avtomatik biriktirish kartaning tarixiga sababi bilan yoziladi.
- Manbaning xonasi o'chirilgan yoki belgilanmagan bo'lsa, lid birinchi faol xonaga tushadi.
- Mijozning ochiq kartasi boshqa xonada bo'lsa, yangi lid ochilmaydi: ariza o'sha kartaning tarixiga "Qayta ariza qoldirdi" bo'lib yoziladi (Muzaffar, 2026-12-25), mijoz bilan bitta operator gaplashadi. Mas'ul, etap va mijoz ma'lumoti o'zgarmaydi, reklama xonasi bu kartani ko'rmaydi.
- Ochiq kartasi bor mijoz reklamadan (qaysi xonaniki bo'lsa ham) qayta ariza qoldirsa, operator **bugun** qo'ng'iroq qiladi (Muzaffar, 2026-12-25). Ochiq lidda bitta qo'ng'iroq vazifasi bo'lgani uchun (4-bo'lim) ikkinchisi qo'shilmaydi: keyingi kunlarga qo'yilgani hozirga suriladi va tarixga yoziladi; bugungi yoki kechikkani joyida qoladi; bo'lmasa — yangisi ochiladi. Raqamni xodim o'zi kiritsa, reja o'zgarmaydi.

**Yo'l tanlovi:** (a) qoida bazada, lid yozilgan tranzaksiyaning o'zida — tanlandi: ikki lid bir vaqtda kelsa ham navbat buzilmaydi (xona qatori qulflanadi); (b) har daqiqada ishlaydigan alohida jarayon — rad: lid kutib qoladi va serverga yana bir qism qo'shiladi; (c) hisoblagichni alohida yuritish — rad: ROP lidni olib qo'ysa yoki zakaz bekor bo'lsa, raqam haqiqatdan ajralib ketadi.

**Dam olayotgan operator — ✅ 2026-12-26** (B4: "faqat ishda bo'lgan operatorlarga"). ROP yoki admin Xona sahifasida operatorga **"Dam berish"** ni bosadi va oxirgi dam kunini tanlaydi (standart — bugun, ko'pi bilan 60 kun).

- Shu kun tugaguncha avtomatik va samaradorlik usulida unga yangi lid o'tmaydi; ertasi kuni navbatga o'zi qaytadi. "Ishga qaytdi" bosilsa — darhol, kutib turgan lidlar ham shu zahoti beriladi.
- Eski mijozlari va vazifalari o'zida qoladi; ROP qo'lda lid bera oladi, operator o'zi ham lid kirita oladi.
- Xonada hamma dam olayotgan bo'lsa — odatdagi navbat: mijoz egasiz qolmaydi. "Spam" bo'lgan mijoz ham (18.5) dam olayotgan yangi odamni kutmaydi.
- Usul tanlanmagan yoki "Qo'lda" bo'lsa, hech narsa o'zgarmaydi.
- **Dam kuni tugadi — ✅ 2026-12-27:** navbat kutib qolgan lid ishga qaytgan operatorga xonadan kimdir (yoki admin) CRM'ni ochishi bilan o'tadi, keyingi lid yoki zakazni kutmaydi (`end_days_off()`, "Xabarlar" bilan birga chaqiriladi). Alohida jarayon kerak emas: CRM'ni hech kim ochmagan paytda lidga qo'ng'iroq qiladigan odam ham yo'q.

**Baza:** `20261226000000_b44_lead_distribution.sql`, `20261226010000_b44_repeat_from_other_room.sql`, `20261226020000_b44_repeat_call_today.sql`, `20261227020000_b44_day_off.sql`, `20261230010000_b44_day_off_ends.sql`. **Test:** `tests/db/lead-distribution.test.ts`, `tests/e2e/lead-distribution.spec.ts`.

### 18.5 Dubl va spamdan himoya (B4.5)

**(1) Takror yuborilgan ariza — ✅ 2026-12-25** (Muzaffar: "Ha, B4.5 ni boshla")

- **Muammo:** Zapier, Tilda yoki Telegram bitta arizani ikki marta yuborsa (qayta urinish, ikki marta bosish, eski lidlarni qayta yuborish), CRM uni yangi ariza deb hisoblardi: ochiq kartada qo'ng'iroq bugunga surilardi, zakaz yoki atkaz bo'lgan mijozga esa yangi lid ochilardi.
- **Qoida:** ariza raqami, manbasi va telefoni bir xil bo'lsa — bu o'sha ariza. Qachon kelsa ham hech narsa o'zgarmaydi: lid, vazifa va tarix yozuvi qo'shilmaydi.
- **Ariza raqami:** `tranid` (Tilda), `leadgen_id` yoki `lead_id` (Facebook/Instagram), `update_id` (Telegram). Oddiy `id` faqat Facebook'ning boshqa maydonlari (`form_id`, `ad_id`, `created_time`) bilan kelsa olinadi: yolg'iz o'zi formaning yoki mijozning doimiy raqami bo'lishi mumkin.
- **Ikki marta bosish:** hamma javobi va formasi bir xil ariza shu manbadan 10 daqiqa ichida yana kelsa va karta hali ochiq bo'lsa, bitta hisoblanadi — raqami yo'q bo'lsa ham, boshqacha bo'lsa ham (Tilda har bosishga yangi raqam beradi). Bitta javobi boshqacha bo'lsa, 10 daqiqadan keyin yoki karta yopilgandan keyin kelsa — haqiqiy qayta ariza.
- **Haqiqiy qayta ariza** (raqami yangi) 18.4 dagidek: ochiq kartaga yoziladi va operator bugun qo'ng'iroq qiladi.
- **Noto'g'ri sozlangan raqam** (masalan, `lead_id`ga Form ID ulangan): bitta raqam ikki xil telefon bilan kelgach, CRM unga ishonmaydi va qaytgan mijoz yangi lid oladi. Chegara: `lead_id`ga har mijozning o'z doimiy raqami (masalan, Telegram ID) qo'yilsa, CRM buni bilmaydi va uning keyingi arizasi hisobga olinmaydi — buni faqat `ignored` soni ko'rsatadi.
- Hisobga olinmagan ariza jadvalda sanaladi (`ignored`), kartada ko'rinmaydi. Ekranga 18.3 "Arizalar jurnali" bilan chiqadi.
- Saqlanadi: telefon, ariza raqami va qolgan javoblarning xeshi (javoblarning o'zi emas; formaning qo'shimcha savollari manba tokeni bilan yopiladi). Mijoz ma'lumoti bazadan o'chirilsa, `app_private.inbound_applications`dagi qatorlari ham qo'lda o'chiriladi.
- **Chegara:** raqamlar shu yangilanishdan boshlab saqlanadi. Undan oldin kelgan ariza qayta yuborilsa, birinchi safar yangi hisoblanadi.

**Yo'l tanlovi:** (a) alohida yopiq jadval — tanlandi: tarixga tegmaydi, 18.3 "Arizalar jurnali" ham shuning ustiga quriladi; (b) raqamni karta tarixida saqlash — rad: ikki marta bosilganda ikkinchi raqam yo'qoladi; (c) telefon bo'yicha vaqtinchalik to'siq — rad: haqiqiy qayta arizani ham yo'qotadi.

**(2) "Spam" bo'lgan raqam qayta kelsa — ✅ 2026-12-25** (Muzaffar: "oldin spam bo'lgan deb yangi odamga tushsin, izohda ko'rinsin")

- Mijozning oxirgi yopilgan kartasi (Lidlar yoki Baza) "Spam" bo'lsa, yangi lid ochiladi va kartaga tizim izoh yozadi: "Oldin Spam bo'lgan: noto'g'ri raqam (12.12.2026, Aziza)". Izoh doska kartasida ham ko'rinadi. Eski karta boshqa xonada bo'lsa, operator ismi yozilmaydi.
- **Yangi odam:** avtomatik va samaradorlik usulida lid shu mijozni "Spam" qilgan operatorlarga tushmaydi. Navbat faqat ularda bo'lsa, lid boshqa operatorning navbatini kutadi; boshqa lidlar kutmaydi. ROP esa kutmasdan qo'lda berishi mumkin.
- Xonadagi hamma operator bu mijozni "Spam" qilgan yoki xonada bitta operator bo'lsa — odatdagi navbat: mijoz egasiz qolmaydi.
- Qo'lda usulida lid "Biriktirilmagan"da turadi, ROP izohdagi ismga qarab beradi (xohlasa, o'sha operatorga ham).
- Raqamni operator o'zi kiritsa, izoh yoziladi, lid o'zida qoladi. "Baza" kartasiga izoh yozilmaydi. "Spam"dan keyin mijozning boshqa kartasi yopilgan bo'lsa (zakaz, atkaz) yoki Bazada ochiq kartasi bo'lsa — belgi yo'q, odatdagi navbat. Excel'dan "Spam" bo'lib kelgan eski qator fayldagi sanasi bilan hisoblanadi.

**Baza:** `20261226030000_b45_same_application.sql`, `20261226040000_b45_spam_again.sql`. **Test:** `tests/db/inbound-duplicates.test.ts`, `tests/db/lead-distribution.test.ts`, `src/features/inbound/parse.test.ts`, `tests/e2e/flows.spec.ts`.
