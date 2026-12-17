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

**Ro'yxat** — jadval: Ism · Telefon (yashirin: +998 90 ***-**-67) · Mahsulot · Manba · Etap · Keyingi vazifa · Kelgan vaqti. Saralash, sahifalash (50 tadan).

**Lid kartochkasi** (o'ng tomondan ochiladigan panel):
- Mijoz: ism, telefon (ko'rsatish tugmasi — har ochilish logga yoziladi), viloyat/manzil, eski mijozmi.
- Mahsulot va manba.
- Tez tugmalar: `Ko'tarmadi` · `Gaplashdik` · `Qayta qo'ng'iroq` · `Buyurtma` · `Rad etdi`.
- Izoh yozish; tarix (kim, qachon, nima qildi).
- Buyurtma formasi: mahsulot(lar), soni, jami summa (qo'lda yoziladi), manzil, yetkazish sanasi.

### 4.3 Vazifalar — 3 ustunli Kanban

```
┌ Muddati o'tgan (3) ┐ ┌ Bugun (12) ────────┐ ┌ Keyingi (27) ──────┐
│ qizil kartochkalar │ │ vaqt bo'yicha      │ │ sana bo'yicha       │
└────────────────────┘ └────────────────────┘ └─────────────────────┘
```
- Ustun **avtomatik** hisoblanadi: muddat < hozir → Muddati o'tgan; bugun → Bugun; ertadan → Keyingi.
- Kartochka: vazifa turi, lid ismi, vaqt, mahsulot. `✓ Bajarildi` tugmasi.
- Sudrash: Keyingi → Bugun (muddat bugunga ko'chadi), Bugun → Keyingi (vaqt so'raladi). Muddati o'tganga sudrab bo'lmaydi.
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

**Hozircha narx qo'lda yoziladi** (amoCRM kabi): operator buyurtmaning jami summasini o'zi kiritadi. Quyidagi jadval — faqat operator uchun ma'lumot; avtomatik narx va chegara keyin qo'shiladi.

| Soni | Jami narx | Bir donasi |
|---|---|---|
| 1 | 400 000 | 400 000 |
| 4 | 950 000 | 237 500 |
| 5 | 1 150 000 | 230 000 |
| 6+ | soni × 225 000 | 225 000 (eng past chegara) |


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
- Tasdiqlangan buyurtmani qaytarish faqat Admin.

## 6. Lid qayerdan keladi

1. Qo'lda qo'shish (`+ Yangi lid`).
2. Webhook: sayt formasi, Facebook/Instagram lid formalari, Telegram bot — bitta umumiy kirish nuqtasi (`/api/inbound/<manba>`), har manbaga alohida kalit.
3. Excel'dan import (keyin).

## 7. Ma'lumotlar modeli (soddalashtirilgan)

| Jadval | Asosiy ustunlar |
|---|---|
| `users` | login, parol xeshi, ism, rol (operator/admin), faol |
| `customers` | ism, telefon (E.164, yashirin), viloyat, manzil, birinchi kelgan sana |
| `products` | nom, bir dona narxi (so'm), faol |
| `sources` | nom, webhook kaliti |
| `leads` | customer, product, source, etap, urinishlar soni, rad sababi, kelgan vaqt, birinchi qo'ng'iroq vaqti |
| `tasks` | lead, tur, muddat (vaqt), bajarildi vaqti, kim |
| `orders` | lead, jami summa, chegirma, manzil, yetkazish sanasi, holat (ERP'da kengayadi) |
| `order_items` | order, product, soni, narx |
| `lead_events` | lead, kim, nima (etap o'zgardi, izoh, telefon ochildi), vaqt |

Biznes qoidalari (etap o'tishi, avtomatik vazifa, dubl) — Postgres funksiyalarida, bitta tranzaksiyada. Raqamlar — view'lardan.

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
E1 Ko'p operator + rahbar paneli va lid taqsimlash · E2 Buyurtmalar bo'limi (holatlar: yuborildi, yetkazildi, qaytdi) · E3 Ombor va mahsulot qoldig'i · E4 Yetkazish/kuryer · E5 Moliya va operator oyligi/bonus · E6 AI agent · E7 Telefoniya integratsiyasi.

## 10. Ochiq savollar

- ~~Q1~~ Javob (2026-11-30): oy raqamlari **va** operator oyligi Dashboard'da ko'rinadi.
- ~~Q2~~ Javob: qo'lda, sayt formasi, Facebook/Instagram, Telegram bot — hammasi.
- ~~Q6~~ Javob: summaning 10 % + har 40 mln uchun 1 mln bonus (4.5).
- ~~Q4~~ Javob: qimmat, ishonmadi, kerak emas, boshqa joydan oldi, Boshqa + izoh maydoni.
- ~~Q5~~ Javob: +1 soat, +3 soat, ertaga 10:00; 5 urinishdan keyin yopish taklifi — tasdiqlandi.
- ~~Q3~~ Javob: 5 ta mahsulot (4.6). Narx hozircha qo'lda.
- Keyinga qoldirildi: avtomatik narx va aralash chegirma (Q7), oylik qaysi summadan — tasdiqlangan yoki to'langan (Q8). Hozircha: tasdiqlangan summadan.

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

## 16. v3 — amoCRM o'rnini bosish: UX va dizayn (2026-12-05)

Kontekst: AJR CRM ishlamay qolgan alohida ERP o'rnini bosadi. 100+ operator, 6–7 ROP. Operatorlar amoCRM'dan keldi: karta pastidagi yozuv qatori, sodda voronka, vazifa/eslatmalarni yaxshi ko'rgan. Muammolar: Kanbanda lid topish, kartada ish sekin, "kimga qachon" noaniq, ko'z charchaydi. Kompyuterlar aralash (1366×768 va 1920×1080).

| # | Bo'lak | Qisqacha | Holat |
|---|---|---|---|
| V1 | Kanban kartochkasi | Faqat: ism, telefon, operator, oxirgi izoh (2 qatorgacha), muddat (kechikkan — qizil, bugun — sariq, keyin — kulrang; qisqa: "10:32", "kecha", "7-dek"). Mahsulot, manba, urinish, to'liq vaqt — sichqoncha ustida. Tez tugmalar faqat sichqoncha kelganda (telefonda doim) | ✅ |
| V2 | Rejim | Birinchi ochilishda kompyuter sozlamasi; tanlov eslab qolinadi; Profilda "Kunduzgi / Tungi / Avto" | ✅ |
| V3 | Dashboard eslatmalari | Faqat vaqt yorlig'i rangli (butun qator qizil emas) | ✅ |
| V4 | Lid kartasi | Bir bosishda natija (Ko'tarmadi; Qayta qo'ng'iroq: 1 soat / ertaga 10:00 / tanlash; Maslahatlashadi; Most zakaz; Zakaz; Atkaz), pastda "Izoh \| Vazifa" yozuv qatori, klaviatura tugmalari; karta to'liq ekranda (yon menyu va tepa qatorsiz, faqat "← orqaga") | ✅ |
| V5 | 3 dizayn varianti | Oq va qora; 3 variant (A Oltin tun, B Kosmos, C Firuza shisha) ko'rsatildi; C tanlandi va qo'llandi. Ranglar `globals.css` tokenlarida, kontrast testi `src/app/theme-contrast.test.ts` (WCAG AA) | ✅ C |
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

## 17. MVP rejasi (2026-12-14) — 6 rol, buyurtma oqimi

Manba: "AJR Sedana CRM: MVP rejasi" (Claude Doc, 14-dekabrda barcha savollar yopilgan). Hozirgi kod davom ettiriladi.

Kelishilgan farqlar (kod qoidalari bo'yicha):
- Kirish — hozirgi login + parol (bcrypt, imzolangan cookie) qoladi; Supabase Auth va Supabase/Vercel'ga xos narsa ishlatilmaydi (CLAUDE.md: self-hosted). Baza — oddiy Postgres migratsiyalari.
- Rollar: admin, rop (ish boshqaruvchi), operator + yangi: logistics, courier, accountant.
- Etaplar (8): Yangi · Qayta aloqa · Aloqa o'rnatilmadi · Qaror qabul qilmoqda · Keyinroq oladi · Buyurtma · Muvaffaqiyatli · Rad etildi. Nom va tartib `funnel_stages` jadvalida (admin tahrirlaydi), mantiq kod (`lead_stage`) bo'yicha. "Spam" o'chirilgan holda qoladi.
- Rad etish sabablari `loss_reasons` jadvalida: Qimmat, Ishonmadi, Boshqa joydan oldi, Kerak emas, Javob bermadi, Boshqa.
- Buyurtma holati: new → approved (ROP) → handed (logistika, kuryer tanlanadi) → success | refused (logistika). Oylik: faqat success summasining 10 %.
- Qayta qo'ng'iroqlar — mavjud `tasks` jadvali (alohida `callbacks` jadvali kerak emas).

| # | Qadam | Holat |
|---|---|---|
| M1 | Tekshiruv: sahifalar va ma'lumot manbai | ☑ |
| M2 | Baza: 3 yangi rol, `funnel_stages`, `loss_reasons`, yangi ustunlar (`leads.buy_later_on`, `leads.last_applied_at`, `tasks.alerted_at`, buyurtma: kuryer, kurs kunlari, holat vaqti va kim), `can_see_order` (logistika — tasdiqlangan buyurtmalar, kuryer — o'ziniki, buxgalter — muvaffaqiyatlilar; bu rollar jadvallarni to'g'ridan o'qimaydi, faqat funksiya orqali), 5 mahsulot. Migratsiya `20261214000000/000100`, test `tests/db/mvp-base.test.ts` | ☑ |
| M3 | Kirish va rollar: savdo rollari (operator, ROP, admin) — avvalgi menyu + "Buyurtmalar"; logistika, kuryer, buxgalter — faqat "Buyurtmalar" va Profil (lid sahifalari, qidiruv, eksport yopiq). `/buyurtmalar` — `order_list()` orqali, buxgalterga mijoz ma'lumoti berilmaydi. Admin yangi rollarni Sozlamalarda beradi. Demo: `logistika`, `kuryer`, `buxgalter`. Test: `tests/e2e/roles.spec.ts` | ☑ |
| M4 | Admin sozlamalari: xona, xodim, mahsulot (avval bor edi) + "Voronka bosqichlari" (nom va tartib; bosqich qo'shilmaydi/o'chirilmaydi) va "Rad etish sabablari" (qo'shish, nomi, faol). Funksiyalar `admin_save_stage`, `admin_save_loss_reason` (faqat admin). Ekranlardagi bosqich nomlari bu ro'yxatdan M7'da olinadi | ☑ |
| M5 | Lid qo'shish: qo'lda (avval bor edi), Excel yoki CSV import (`;` yoki `,`), 1 haftalik qoida bitta `ingest` funksiyasida (qo'lda, webhook, import uchun): telefonning oxirgi arizasidan 7 kun o'tmagan bo'lsa yangi lid ochilmaydi, mavjud lidga (yopilgan bo'lsa ham) "Qayta ariza" yoziladi; 7 kundan keyin — yangi lid. Ochiq lid bo'lsa har doim unga qo'shiladi (bitta mijozga ikkita ochiq lid bo'lmaydi). Migratsiya `20261214000400`, test `tests/db/mvp-leads.test.ts` | ☑ |
| M6 | Taqsimlash: ro'yxat (filtr "Biriktirilmagan", Xonadagi havola) va "Tanlash → operatorga berish" avval bor edi. Endi: tizim hech qachon o'zi biriktirmaydi (xonada bitta operator bo'lsa ham; operator o'zi kiritgan lid — uniki); lid boshqa xonaga o'tmaydi (`assign_leads` — `OTHER_ROOM`, admin uchun ham). Migratsiya `20261214000500` | ☑ |
| M7 | Operator ish joyi (doska, karta, izoh, tarix avval bor edi). Endi: etap nomlari va tartibi `funnel_stages`dan (admin o'zgartirsa — keyingi sahifa ochilishida hamma joyda); 8 etap, "Spam" yo'q (eski Spam lidlar "Rad etildi" + "Boshqa" bo'ldi, izohda eski sabab); "Rad etildi" sababi admin ro'yxatidan (`leads.loss_reason_id`; "Boshqa" — izoh majburiy; nofaol sabab olinmaydi); "Keyinroq oladi" sanasi `leads.buy_later_on`da (Toshkent sanasi, o'sha kuni 10:00 vazifa); "Muvaffaqiyatli"ga qo'lda o'tkazib bo'lmaydi va undan chiqarib bo'lmaydi (buyurtma natijasi, M9). Eski Excel'dagi etap nomlari ham taniladi. Migratsiya `20261214000600` | ☑ |
| M8 | Ogohlantirishlar. CRM ichida (qo'ng'iroqcha, hammaga o'z ko'rinishi bo'yicha): "N ta yangi lidga 30 daqiqadan beri qo'ng'iroq qilinmadi" va "N ta qayta qo'ng'iroq 3 kundan beri bajarilmadi" (bugungi qo'ng'iroqlar — Vazifalar/Dashboard, avval bor edi). Telegram: ilova serveri har daqiqada `app_private.take_alerts()` ni chaqiradi (har ogohlantirish bir marta: `leads.response_alerted_at`, `tasks.alerted_at`), xabar xonaning ROP'iga (ROP bo'lmasa — adminga) boradi; xabarda mijoz ismi/telefoni yo'q, faqat lid havolasi. Sozlash: server o'zgaruvchilari `TELEGRAM_BOT_TOKEN`, `APP_URL` (namuna faylida), xodimga "Telegram chat ID" — Sozlamalarda (admin). Reliz paytidagi eski kechikishlar Telegramga yuborilmaydi. Migratsiya `20261214000700` | ☑ |
| M9 | Buyurtmalar oqimi. Operator buyurtmani kurs kunlari bilan beradi (majburiy, 1–365), holati "Yangi" (kodda eski `confirmed` qiymati). ROP (o'z xonasi) yoki admin — "Tasdiqlash"; logistika (yoki admin) — kuryerni tanlab "Kuryerga topshirish", keyin "Muvaffaqiyatli" yoki "Rad etildi" (sabab majburiy). Lid natijaga ergashadi (Muvaffaqiyatli / Rad etildi + sabab izohda). Tasdiqlangandan keyin lid etapini hech kim qo'lda qaytarmaydi (`ORDER_LOCKED`). Holat paneli (4 qadam, sana va kim) — lid kartasida va Buyurtmalar sahifasida, tugmalar faqat ruxsati borga; tarixda "Buyurtma: Tasdiqlandi · kuryer". Bitta lidda bitta faol buyurtma (indeks). Kuryer o'z ro'yxatini ko'radi. "Keyinroq oladi" eslatmasi — M7. Demo: eski buyurtmalar yoshiga qarab yo'lda. Funksiyalar `order_approve`, `order_hand`, `order_close`, `courier_list`, `order_list(p_lead)`. Migratsiya `20261214000800` | ☑ |
| M10 | Hisobot va oylik. "Hisobot" sahifasi (admin, ROP — o'z xonasi, buxgalter): oy tanlanadi, har operator bo'yicha xona, lidlar, buyurtmalar (soni, summasi), muvaffaqiyatli (soni, summasi), rad etilgan va oylik; pastda "Jami". Oylik = shu oyda logistika "Muvaffaqiyatli" deb yopgan buyurtmalar summasining 10 foizi (`closed_at` bo'yicha). Eski 40 mln bonusi 0 qilindi (Sozlamalarda qayta yoqsa bo'ladi). "Excel yuklab olish" (`/api/hisobot?oy=YYYY-MM`) — mijoz ma'lumoti yo'q. Dashboard oyligi ham shu qoidada; bekor qilingan buyurtma hech qayerda sanalmaydi. Analitikada rad sabablari admin ro'yxati nomi bilan. Funksiya `salary_report(p_month)`. Migratsiya `20261214000900` | ☑ |
| M11 | 1 haftalik sinov | ☐ |

### Backend rejasi (2026-12-16, Twenty va Frappe CRM tahlilidan)

Batafsil: "Twenty va Frappe CRM: taqqoslash" hujjatining "Backend tahlili" yorlig'i. 12 qadam, har biri alohida ishlaydi.

| # | Qadam | Holat |
|---|---|---|
| B1 | Outbox va ishchi. Fon ishlari Postgres'da (`app_private.outbox`, Redis yo'q): ishchi har 15 soniyada muddati kelgan ishlarni 2 daqiqalik "ijara" bilan oladi (`for update skip locked` — bir nechta server bir ishni ikki marta bajarmaydi), bajarilmasa 1, 5, 30, 120 daqiqadan keyin qayta urinadi, 5 urinishdan keyin to'xtaydi. Telegram ogohlantirishlari shunga o'tdi (endi qayta yuboriladi). Admin: Sozlamalar → "Fon ishlari" (holat, xato, "Qayta urinish"). Ishchi hozircha ilova serveri ichida. Migratsiya `20261216000000` | ☑ |
| B2 | Admin yangi etap qo'shadi: Sozlamalar → "Voronka bosqichlari" → "Yangi bosqich nomi". Ochiq etap, "Buyurtma"dan oldin turadi, "Qayta aloqa"dek ishlaydi (sana + vazifa). Faqat qo'shilganini o'chirish mumkin, ichida lid bo'lmasa. Hisobot va oylik ichki kodga qaraydi | ☑ |
| B3 | Etapda turgan vaqt. `stage_times(dan, gacha)`: har etapda odatda (mediana) va o'rtacha qancha turiladi, faqat tugagan turishlar; RLS bo'yicha (operator — o'ziniki). Analitikada "Etapda qancha turadi" jadvali. Migratsiya `20261216000100` | ☑ |
| B4 | Avtomatik taqsimlash, har xona uchun admin tanlaydi (Sozlamalar → Xonalar): "Qo'lda" (standart, M6 qoidasi — ROP beradi), "Navbat bilan" (xona operatorlari navbatma-navbat), "Kam yuklanganga" (ochiq lidi eng kam operator). Faqat xonasi bor, egasiz yangi lid (`lidlar`), faqat faol operatorlar; lid xonasidan chiqmaydi; tarixda "assigned" (`auto: true`). Bir vaqtda kelgan lidlar xona qatori qulfi bilan navbatga turadi. Migratsiya `20261216000200` | ☑ |
| B5 | SLA qoidalari: 30 daqiqa va 3 kun endi Sozlamalarda ("Kechikish chegaralari"); ish soatlari hisobga olinmaydi | ☑ |
| B6 | Saqlangan ko'rinishlar: Filtr → "Ko'rinishlar" (har kim o'ziniki, /lidlar va /baza) | ☑ |
| B7 | Qo'shimcha maydonlar: Sozlamalar → "Qo'shimcha maydonlar" (matn, son, sana, ro'yxat; maxfiy — Anketada, tarixga qiymati yozilmaydi). Eksport va filtrga hali kirmaydi | ☑ |
| B8 | Ruxsatlar: Sozlamalar → "Ruxsatlar" — ROP va buxgalterdan eksport, import, hisobotni olib qo'yish (SQLda tekshiriladi). Yangi huquq berish yo'q — qaror: bu admin ishi | ☑ |
| B9 | Webhook va avtomatlashtirish: Sozlamalar → "Webhooklar" (yangi lid, etap o'zgardi; HMAC imzo; faqat ID va etap) va "Avtomatik vazifalar" (etap → vazifa). Buyurtma hodisalari va Telegram harakati hali yo'q | ☑ |
| B10 | Ko'p kompaniya — anchadan keyin (foydalanuvchi qarori). Hamma RLS'ga tegadi | ⏸ |
| B11 | Ochiq REST API: Sozlamalar → "API kalitlar" (xodim nomidan, RLS bilan); GET/POST /api/v1/leads (qidiruv 3+ belgi, 20 ta), GET /api/v1/orders?lead=. So'rov chegarasi (rate limit) hali yo'q | ☑ |
| B12 | Telegram ertalabki xabar (09:00 dan keyin, kuniga bir marta): operatorga bugungi va kechikkan vazifalar soni, ROP/adminga kechagi lid, buyurtma, summa. Faqat raqamlar. Bot buyruqlari (/vazifalar) hali yo'q | ☑ |
