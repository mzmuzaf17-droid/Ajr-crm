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
| D-06 | ~~Bir telefon 7 kun ichida qayta kelsa — eski kartochkaga qo'shiladi~~ → D-27 bilan almashtirildi | Muzaffar |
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
| D-23 | Stack: Next.js 16 + Supabase + Vercel + GitHub; shadcn/ui; Vitest, pgTAP, Playwright (hosting D-34 bo'yicha aniqlashtirildi) | Reja |
| D-24 | Mahsulot narxlari: asl narx (ma'lumot) + 3 sotuv narxi (lid, standart, baza) + eng past narx; operator har safar narx turini tanlaydi yoki qo'lda yozadi | G0 intervyusi |
| D-25 | Buyurtmani ish boshqaruvchi tasdiqlaydi yoki operatorga qaytaradi — MVP'ga kiradi | G0 intervyusi |
| D-26 | Ikki smena: 1-smena 09:00–18:00, 2-smena 15:00–21:00; har operatorda doimiy smena | G0 intervyusi |
| D-27 | Eski mijozdan ariza: avtomatik qo'shish yo'q, yangi lid "Eski mijoz" belgisi bilan; ish boshqaruvchi hal qiladi | G0 intervyusi |
| D-28 | Operatorning asosiy ko'rsatkichi — tasdiqlangan buyurtma summasi (tasdiq % emas) | G0 intervyusi |
| D-29 | Kanbanda sudrash mumkin, lekin etap oyna orqali tasdiqlangach o'zgaradi | G0 intervyusi |
| D-30 | Hamma xodim kompyuterda ishlaydi; telefonga moslash talab qilinmaydi | G0 intervyusi |
| D-31 | Direktor ham to'liq telefon raqamini ko'radi (faqat ko'rish) | G0 intervyusi |
| D-33 | Yangi tizim kelajakda eski ERP'ni to'liq almashtiradi; MVP — birinchi bosqich, keyingi modullarga yo'l ochiq quriladi | Muzaffar |
| D-34 | Sinov — Supabase Cloud + Vercel (faqat soxta ma'lumot); haqiqiy ma'lumot — O'zbekistonda, Airnet serverida (self-hosted Supabase + Next.js Docker) | Muzaffar |
| D-35 | Airnet VPS (4 CPU, 6 GB RAM, 100 GB SSD): pilot uchun yetarli, faqat kerakli Supabase servislari; to'liq o'tishdan oldin 8 GB RAM tavsiya | Muzaffar |
| D-36 | Arxitektura: oddiy Postgres + o'z sessiyamiz (bcrypt + imzolangan cookie), Supabase Auth/PostgREST/Realtime ishlatilmaydi; jonli yangilanish 8 soniyalik so'rov bilan; demo — PGlite; baza testlari — Vitest + PGlite | Claude (prototip), Muzaffar tasdiqlaydi |
| D-32 | Nomlash: xonaning "1 lid narxi" → "1 lid xarajati" (`rooms.lead_cost`), mahsulotning "Lid narxi" bilan adashmasligi uchun | Claude taklifi |

## 2. Taxminlar (2026-11-29 G0 intervyusida ko'rib chiqildi)

| ID | Taxmin | Holat |
|---|---|---|
| A01 | Rad etdi, Bog'lanib bo'lmadi, Spam, Dublikat — kanbanda bitta "Yo'qotildi" ustuni, turi kartochkada | Tasdiqlandi (2026-11-29) |
| A02 | Buyurtma uchun majburiy: ism, telefon, viloyat, tuman, ko'cha/uy, savat ≥1, ORD (`^ORD-\d{3,}$`); mo'ljal ixtiyoriy | Tasdiqlandi (2026-11-29) |
| A03 | Ko'tarmadi jadvali: 15 daq → 1 soat → 3 soat → ertasi 10:00 → har kuni 10:00; 5 kundan keyin avtomatik "Bog'lanib bo'lmadi" | Tasdiqlandi (2026-11-29); vaqtlar operator smenasiga suriladi (D-26) |
| A04 | Narxni faqat admin belgilaydi; operator narx va chegirmani o'zgartira olmaydi | O'zgardi → D-24 |
| A05 | To'liq telefon: operator (o'z lidi), ish boshqaruvchi (o'z xonasi), admin; direktor ko'rmaydi | O'zgardi → D-31 (direktor ham ko'radi) |
| A06 | "Qayta ochish": operator (o'z lidi) va ish boshqaruvchi; Ko'tarmadi etapiga, 15 daqiqaga urinish vazifasi | O'zgardi → D-25. Yo'qotilgan lidni qayta ochish taklifdagidek qoldi; buyurtmani qayta ochish yo'q |
| A07 | Direktor — hamma xonani faqat o'qiydi; sozlamalar faqat adminda | Tasdiqlandi (2026-11-29) |
| A08 | Ish soatlari 09:00–20:00 (Toshkent); jadval vaqtlari shu oraliqqa suriladi | O'zgardi → D-26 (ikki smena) |
| A09 | Bir vaqtda tahrirlash: yumshoq qulf (2 daq) + `version` | Tasdiqlandi (2026-11-29) |
| A10 | Partiya = bitta "biriktirish" bosilishi (1 ta lid bo'lsa ham) | Tasdiqlandi (2026-11-29): "oxirgi marta nechta lid olgan" |
| A11 | 7 kun ichida takroriy ariza: lid yo'qotilgan bo'lsa — qayta ochiladi (Yangi, o'sha operatorda); buyurtma bo'lgan bo'lsa — faqat bildirishnoma | O'zgardi → D-27 |
| A12 | "Gaplashilgan" = etapi Qayta qo'ng'iroq, Buyurtma yoki Rad etdi bo'lgan lid; tasdiq % = buyurtma / gaplashilgan | O'zgardi → D-28. M3 uchun "gaplashilgan" ta'rifi saqlandi |
| A13 | Spam va Bog'lanib bo'lmadi uchun kamida 1 qo'ng'iroq urinishi majburiy | Tasdiqlandi (2026-11-29) |
| A14 | Qo'ng'iroq urinishi = "Qo'ng'iroq qilish" tugmasi bosilishi (MicroSIP haqiqiy qo'ng'iroqni bildirmaydi) | Tasdiqlandi (2026-11-29) |
| A15 | "Kun yopildi" operatorga yangi lid biriktirilmaydi; o'zidagi lidlar o'zida qoladi | Tasdiqlandi (2026-11-29) |
| A16 | Mahsulot narxlari maketdagi namuna; haqiqiy narxlar admin tomonidan kiritiladi | Tasdiqlandi (2026-11-29): haqiqiy narxlarni admin pilotdan oldin kiritadi |
| A17 | Sog'liq javoblari eksportga va kelajakdagi AI'ga yuborilmaydi | Tasdiqlandi (2026-11-29) |
| A18 | Asosiy qurilma — kompyuter brauzeri (Chrome); rahbar paneli telefonda ham ishlaydi | O'zgardi → D-30 |
| A19 | Bildirishnoma ovozi faqat tab ochiq bo'lganda; push yo'q | Tasdiqlandi (2026-11-29) |
| A20 | Kanbanda faqat oxirgi 7 kunda yopilgan lidlar; eskilari ro'yxatda filtr bilan | Tasdiqlandi (2026-11-29) |
| A21 | Kanbanda kartochkani sudrab etap o'zgartirilmaydi (faqat kartochka ichidan) | O'zgardi → D-29 |
| A22 | Qo'ng'iroq xulosasi bloki MVP'da bo'sh holat matni bilan turadi | Tasdiqlandi (2026-11-29) |

## 3. Ochiq savollar

| ID | Savol | Kim javob beradi | Bloklaydi |
|---|---|---|---|
| Q-01 | Supabase serveri qaysi davlatda bo'ladi va mijozdan rozilik matni qanday? (shaxsiy ma'lumotlar qonuni) | Kompaniya yuristi | Javob (2026-11-29, aniqlashtirildi): haqiqiy ma'lumot O'zbekistonda, Airnet serverida (D-34); Supabase Cloud va Vercel — faqat sinov, soxta ma'lumot. Rozilik matni — Q-11 |
| Q-02 | IP-telefoniya provayderi kim, API'si bormi? (o'tkazib yuborilgan qo'ng'iroq → lid, yozuvlar) | Muzaffar | Keyingi bosqich |
| Q-03 | Mahsulotlarning haqiqiy narxlari | Muzaffar | Javob: seed'da namuna narxlar; haqiqiy narxlarni (asl, lid, standart, baza, eng past) admin pilotdan oldin kiritadi |
| Q-04 | Har mahsulotning 1 donasi necha kunga yetadi | Muzaffar | Keyingi bosqich |
| Q-05 | Eski ERP'dagi ORD raqamining aniq formati | Muzaffar | Javob: `ORD-123` (ORD-, kamida 3 raqam), admin sozlamada o'zgartira oladi |
| Q-06 | intent.md'ni kim tasdiqlaydi; byudjet va muddat | Direktor | Javob: direktor rozi (2026-11-29). intent.md ni D-25 bo'yicha yangilash kerak — Q-10 |
| Q-07 | Tumanlar ro'yxati manbasi (oldingi `crm-system` loyihasidagi ro'yxatni ishlatsa bo'ladimi) | Muzaffar | Javob: Claude ochiq rasmiy ro'yxatdan tayyorlaydi (S01), Muzaffar tekshiradi |
| Q-08 | Pilot uchun qaysi xona | Direktor + Muzaffar | Javob: Muzaffar biladi; S16 da sozlamalarga kiritiladi |
| Q-09 | A01–A22 taxminlarini tasdiqlash | Muzaffar | Yopildi (2026-11-29) |
| Q-10 | intent.md 3- va 5-bo'limida "buyurtmani tasdiqlash MVP'ga kirmaydi" deyilgan, D-25 esa uni qo'shdi. intent.md ni Muzaffar qo'lda yangilaydi | Muzaffar | S17 dan oldin |
| Q-11 | Mijozdan shaxsiy ma'lumotga rozilik matni (Q-01 qoldig'i) | Kompaniya yuristi | Pilot (S16) |
| Q-12 | Airnet serveri: VPS yoki ajratilgan server; CPU/RAM/disk; Docker o'rnatish mumkinmi; domen va HTTPS; zaxira uchun ikkinchi joy; kim boshqaradi | Muzaffar + Airnet | Qisman javob (2026-11-29): VPS, 4 CPU, 6 GB RAM, 100 GB SSD (D-35). Hali ochiq: operatsion tizim, Docker ruxsati (KVM), domen va HTTPS, zaxira uchun ikkinchi joy, kim boshqaradi. Bloklaydi: Airnet'da sinov o'rnatish (S04 dan keyin) |
| Q-13 | Prod'da xato kuzatuvi: Sentry (chet el, faqat shaxsiy ma'lumotsiz texnik xatolar) yoki Airnet'da o'zimiz o'rnatadigan vosita (GlitchTip) | Muzaffar (yurist bilan) | Javob (2026-11-29): Muzaffar rozi — prod'da ham Sentry, faqat texnik ma'lumot (telefon, ism, sog'liq javoblari yuborilmaydi) |
| Q-14 | Sinov bazasi: Supabase'da `ajr-crm-dev` loyihasi (bepul tarifda 2 ta faol loyiha chegarasi: bittasini to'xtatish yoki pullik tarif) — yoki sinovni to'g'ridan-to'g'ri Airnet'da qilish | Muzaffar | Haqiqiy baza bilan sinov |
| Q-15 | Admin uchun 2 bosqichli kirish (TOTP ilova, masalan Google Authenticator) | Muzaffar | Amalga oshirildi (2026-11-30): admin `/mfa`da yoqadi; sozlamalar va eksport faqat kod bilan. Haqiqiy bazada majburiy, demo bazada ixtiyoriy. Muzaffar tasdiqlashi kerak: boshqa rollarga ham kerakmi? |
| Q-16 | D-36 arxitekturasini tasdiqlash (Supabase Auth/Realtime o'rniga o'z sessiya va 8 soniyalik yangilanish) | Muzaffar | Keyingi bo'laklar |

## 4. G0 intervyusi qarorlari (2026-11-29)

### D-24 · 2026-11-29 · Mahsulot narxlari
Kontekst: A04 da narxni faqat admin belgilaydi, operator o'zgartirmaydi deb taxmin qilingan edi. Haqiqatda har mahsulotda bir nechta narx bor va operator holatga qarab narxni tanlaydi.
Qaror: har mahsulotda (1 dona uchun) asl narx — faqat ma'lumot uchun, savatda ko'rsatilmaydi; lid narxi — reklamadan kelgan yangi mijoz; standart narx; baza narxi — oldin olgan mijoz; eng past narx — operator qo'lda bundan pastga tushira olmaydi. Savatda operator har mahsulot uchun narx turini o'zi tanlaydi (oldindan tanlangan tur yo'q) yoki "Qo'lda" narx yozadi. Qo'lda narxga sabab so'ralmaydi, o'zgarish tarixga yoziladi. Narxlarni faqat admin belgilaydi.
Misol (Muzaffar, 4 dona): asl 1 600 000, lid 1 200 000, standart 1 000 000, baza 950 000; qo'lda 900 000 yoki 1 100 000 bo'lishi mumkin.
Muqobillar: soniga qarab paket narxi — rad etildi, narx har dona uchun. Pastki chegara = 3 narxning eng pasti — rad etildi (misoldagi 900 000 baza narxidan past).
Ta'sir: spec 2, 3, 4.1 (`products`, `lead_items.price_kind`), 7.4; ui 6.3; AC-41, AC-47; S01, S09.

### D-25 · 2026-11-29 · Buyurtmani ish boshqaruvchi tasdiqlaydi
Kontekst: A06 (qayta ochish) savoliga javob: buyurtmani ish boshqaruvchi tasdiqlaydi; tasdiqlangan lidni faqat logistika o'zgartiradi, operator tegina olmaydi; tasdiqlanmasa qayta aloqaga qaytadi.
Qaror: "Buyurtma chiqarildi" → `order_review = pending` → ish boshqaruvchi "Tasdiqlash" (lid qulflanadi, MVP'da faqat admin o'zgartiradi, keyin logistika roli) yoki "Qaytarish" (sabab + vaqt majburiy, lid o'sha operatorda "Qayta qo'ng'iroq"ga qaytadi). Summa faqat tasdiqlangan buyurtmalardan hisoblanadi. Yo'qotilgan lidni qayta ochish taklifdagidek qoldi (operator o'z lidini, ish boshqaruvchi o'z xonasini).
Muqobillar: alohida "Tasdiqlanmagan" bo'lim — rad etildi (operatorga qaytarish tanlandi). Tasdiqlashni keyingi bosqichga qoldirish — rad etildi.
Ta'sir: intent.md bilan zid (Q-10); spec 3, 4.1 (`leads.order_review`), 5.1–5.3, 6.7, 7.5, 11 (M4), 13, 14; AC-26…AC-29, AC-38; yangi bo'lak S17.

### D-26 · 2026-11-29 · Ikki smena
Kontekst: A08 da ish soatlari 09:00–20:00 deb taxmin qilingan edi.
Qaror: 1-smena 09:00–18:00, 2-smena 15:00–21:00. Har operatorga admin doimiy smena belgilaydi (`profiles.shift`). Ko'tarmadi jadvali va qayta qo'ng'iroq vaqti operator smenasidan tashqariga tushsa, uning keyingi smenasi boshiga suriladi. Qayta qo'ng'iroq oynasida faqat smena soatlari ko'rsatiladi.
Ta'sir: spec 4.1 (`profiles.shift`, `app_settings.shifts`), 5.2, 6.3; ui 6.3; AC-40, AC-48; S01, S08.

### D-27 · 2026-11-29 · Eski mijoz (D-06 va A11 o'rniga)
Kontekst: Har xonada takroriy arizalar bo'yicha o'z tartibi bor; buni ish boshqaruvchi hal qilishi kerak.
Qaror: avtomatik qo'shish va qayta ochish yo'q. Bazada bor telefondan kelgan ariza yangi lid bo'lib taqsimlanmaganlarga tushadi va "Eski mijoz" belgisi bilan chiqadi: oldingi lidlar soni, oxirgisi qachon, kimda, natijasi. Ish boshqaruvchi biriktiradi yoki "Dublikat" deb yopadi. Lid biriktirilgach, operator oldingi murojaatlarni ko'radi (intervyuda yakuniy javob shu bo'ldi). Idempotentlik (bir xil tranid) o'zgarmadi. `duplicate_window_days` sozlamasi olib tashlandi.
Muqobillar: xona sozlamasi bo'yicha avtomatik qoida — rad etildi (murakkab).
Ta'sir: spec 4.1 (`dedup_result`), 6.2, 6.7, 7.5, 11 (M6); AC-15, AC-16, AC-17; S03, S05.

### D-28 · 2026-11-29 · Operator ko'rsatkichi — summa
Kontekst: Operator reklama lididan tashqari eski mijozlar bilan ham ishlab buyurtma chiqaradi, shuning uchun "buyurtma / olgan lid" foizi uni to'g'ri o'lchamaydi.
Qaror: operator kartochkasi va ekranida asosiy raqam — tasdiqlangan buyurtma summasi va soni (bugun / oy); tasdiq % ko'rsatilmaydi. Partiya statistikasida (D-21) partiya bo'yicha buyurtma % qoladi. Kunlik hisobotda M4 = buyurtma summasi; M3 (bog'lanish darajasi) uchun "gaplashilgan" ta'rifi saqlandi.
Ta'sir: spec 7.3, 7.5, 11; ui 6.2, 6.5; AC-29.

### D-29 · 2026-11-29 · Kanbanda sudrash
Qaror: kartochkani boshqa ustunga sudrash mumkin; tashlanganda kartochka ichidagi oyna ochiladi (qayta qo'ng'iroq vaqti, buyurtma tekshiruvi, yo'qotish turi va sababi). Oyna tasdiqlanmaguncha etap o'zgarmaydi. "Buyurtma chiqarildi" ustunidan sudrab bo'lmaydi.
Ta'sir: spec 5.3, 7.3; ui 6.2; AC-44; S10.

### D-30 · 2026-11-29 · Faqat kompyuter
Qaror: hamma xodim kompyuterda (Chrome) ishlaydi; 375px telefon talabi olib tashlandi. Tekshiruv o'lchamlari 1440px va 1280px.
Ta'sir: spec 10; plan S06; `ui-verifier` agenti.

### D-31 · 2026-11-29 · Direktor to'liq telefonni ko'radi
Qaror: direktor to'liq telefon raqamini ko'radi (`get_full_phone` unga ham ruxsat beradi), lekin hech narsani o'zgartirmaydi va sog'liq javoblarini (`lead_private`) ko'rmaydi.
Ta'sir: spec 3, 9.6; pgTAP testlari.

### D-32 · 2026-11-29 · "1 lid xarajati" nomi
Kontekst: D-24 dan keyin "Lid narxi" ikki xil ma'noda ishlatilardi: xonaning reklama xarajati va mahsulotning sotuv narxi.
Qaror: xona uchun "1 lid xarajati" (`rooms.lead_cost`, `batches.lead_cost_snapshot`); "Lid narxi" faqat mahsulot narxi turi uchun.
Ta'sir: spec 2, 3, 4.1, 6.5, 7.5, AC-20, AC-25; ui 6.5; plan S05.

### D-33 · 2026-11-29 · Eski ERP'ni to'liq almashtirish
Kontekst: Muzaffar: yangi tizim eski ERP o'rniga qilinmoqda, kelajakda hamma narsa shu tizimda bo'ladi.
Qaror: MVP (lid → tasdiqlangan buyurtma) — birinchi bosqich. Keyingi bosqichlar: buyurtma, logistika va kuryer, BTS, vykup, ombor, oylik va bonus, qayta sotuv, telefoniya, AI. Hozir qurilmaydi, lekin ma'lumotlar modeli va kod tuzilmasi ularga ochiq: modullar alohida domen, rollar kengayadi, `customers` markaziy yozuv.
Ta'sir: spec 1, 14; intent.md (Q-10).

### D-34 · 2026-11-29 · Muhitlar va server joylashuvi
Kontekst: Muzaffar: hozir Supabase va Vercel'da sinaymiz, keyin haqiqiy ma'lumot O'zbekistondagi Airnet serveriga joylanadi.
Qaror: Supabase Cloud (`ajr-crm-dev`) va Vercel — faqat sinov va preview, faqat soxta ma'lumot; Supabase Cloud'da prod loyiha ochilmaydi. Prod — Airnet serverida self-hosted Supabase (Docker Compose) va Next.js `standalone` konteyneri. Kod faqat bulutda bor xususiyatlarga bog'lanmaydi (CLAUDE.md qoidasi), rejalashtirilgan ishlar `pg_cron`da, so'rov chegarasi bazada. Zaxira Airnet tomonda, O'zbekistonda.
Xavf: self-hosted Supabase'ni yangilash, zaxira va monitoring endi o'z zimmamizda; Airnet'da erta sinov o'rnatish tavsiya etiladi (plan).
Ta'sir: spec 1, 8.1, 9.4, 9.10, 9.11, 10; plan 0.1, 0.4, S00, S16; BOSHLASH 4, 8, 9; CLAUDE.md; Q-01, Q-12, Q-13.

### D-35 · 2026-11-29 · Airnet VPS hajmi
Kontekst: Q-12 ga javob: VPS, 4 CPU, 6 GB RAM, 100 GB SSD.
Qaror: pilot (1 xona) uchun yetarli, lekin xotira tor. Shuning uchun self-hosted Supabase'dan faqat kerakli servislar ishga tushiriladi: Postgres, Auth, PostgREST, Realtime, Kong. Keraksizlari o'chiriladi (analytics/Logflare, Vector, imgproxy, Edge Functions; Storage va Studio — kerak bo'lgandagina). Postgres xotirasi shu hajmga sozlanadi (`shared_buffers` ~1,5 GB). Next.js shu serverda bitta konteynerda. Zaxira nusxalar shu diskda emas, boshqa joyda saqlanadi.
Tavsiya: hamma xonalarga (5–6 xona, kuniga 1000+ lid) o'tishdan oldin RAM'ni 8 GB ga oshirish; yuklama sinovini (AC-95) aynan shu VPS'da o'tkazish.
Ta'sir: plan S00 (`docker-compose.example.yml`), S16 (yuklama sinovi Airnet'da).

### D-36 · 2026-11-29 · Prototip arxitekturasi (TASDIQ KUTILMOQDA)
Kontekst: Supabase sinov loyihasini ochish ruxsat bermadi (bepul tarifda joy yo'q, pul talab qilishi mumkin). Prod esa Airnet'dagi 6 GB VPS'da bo'ladi (D-34, D-35). Prototipni hoziroq Vercel'da bosib ko'rish kerak edi.
Qaror:
- Biznes qoidalari, RLS, view'lar — o'zgarmadi: hammasi Postgres'da (spec 5, 6, 9). Supabase bilan ham, oddiy Postgres bilan ham bir xil migratsiyalar ishlaydi (`auth.uid()`, `authenticated` roli platforma migratsiyasida shartli yaratiladi).
- Kirish: Supabase Auth o'rniga o'z sessiyamiz — telefon + parol (bcrypt), 12 soatlik imzolangan HttpOnly cookie (jose, HS256), `proxy.ts` tekshiradi. Har so'rov bazaga `set local role authenticated` + JWT claims bilan boradi, shuning uchun RLS aynan Supabase'dagidek ishlaydi.
- Realtime o'rniga: rahbar paneli va bildirishnomalar har 8 soniyada yangilanadi (AC-11 ≤ 10 s). Brauzer yopiq bo'lsa so'rov yuborilmaydi.
- Ma'lumotlar bazasi: `DATABASE_URL` bo'lsa — haqiqiy Postgres (Supabase Cloud sinov uchun, Airnet prod); bo'lmasa — ichki PGlite (WASM Postgres) va soxta demo ma'lumot. Vercel demo shunday ishlaydi.
- Baza testlari pgTAP o'rniga Vitest + PGlite: haqiqiy Postgres yadrosi, Docker shart emas, CI'da ham ishlaydi (40 ta test: RLS, etap mashinasi, savat, jadval, bildirishnomalar, view'lar).
Muqobillar: to'liq Supabase stack (Auth, PostgREST, Realtime) — Airnet'dagi 6 GB VPS'da 8–10 ta qo'shimcha konteyner, yangilash va zaxira og'irroq; Supabase loyihasisiz demo umuman bo'lmas edi.
Qo'shimcha (2026-11-30): admin 2 bosqichli kirish (TOTP, 5 xato urinishdan keyin 10 daqiqa blok) qo'shildi; Sentry ulandi (shaxsiy ma'lumot yuborilmaydi, Q-13); demo baza build vaqtida bir marta yaratilib (snapshot), har bir serverless nusxa shu nusxani yuklaydi — ID'lar hamma nusxada bir xil, sovuq start ~0,8 s; RLS va hisobot so'rovlari 100 000 lid uchun optimallashtirildi.
Xavf va qolgan ish: parol bilan kirish urinishlari soni hali cheklanmagan; demo'da bir nusxada qilingan o'zgarish boshqa nusxada ko'rinmasligi mumkin (haqiqiy bazada bunday muammo yo'q — Q-14).
Ta'sir: CLAUDE.md, README, plan 0.1; spec 9.4–9.5 (Supabase kalitlari o'rniga DATABASE_URL va SESSION_SECRET).

### D-37 · 2026-11-30 · Operator oynasi: amoCRM funksiyalari namuna sifatida
Kontekst: Muzaffar operator oynasini kuchaytirishni va amoCRM'dagi funksiyalarni namuna qilib olishni so'radi. Hozirgi oyna bilan solishtirilganda amoCRM'da bor, bizda yo'q narsalar ro'yxati berildi; Muzaffar uchtasini tanladi.
Qaror: S18 bo'lagi — (1) qidiruv va saqlangan filtrlar (`‹ ›` ham shu filtr bo'yicha), (2) kanban ustunida summa, kartochkada etapda turgan vaqt, (3) lid teglari (admin yaratadi, lidni o'zgartira oladigan xodim qo'yadi). Faqat kompyuter ekrani uchun (operatorlar ofisda kompyuterda ishlaydi). amoCRM'ning faqat funksiyalari olinadi; ko'rinish `docs/ui.md` va o'z dizaynimiz bo'yicha.
Muqobillar: tayyor javoblar va suhbat skripti — bu safar tanlanmadi; teglarni operatorning o'zi yaratishi — rad etildi (teglar tartibsiz ko'payib ketadi, hisobotda foydasiz bo'ladi).
Taxminlar (tasdiqlansin): saqlangan filtrlar shaxsiy, bir xodimga 10 tagacha; operator teg qo'yishi tarixga yoziladi, lekin bildirishnoma yubormaydi.
Ta'sir: spec 7.3, AC-100–AC-105; plan S18; ui.md 6.2; yangi migratsiya.

### D-38 · 2026-11-30 · SalesGo tajribasidan olinadigan imkoniyatlar
Kontekst: Muzaffar SalesGO-Ai (salesgo.tech) CRM'ini o'rganib, foydali imkoniyatlarni olishni so'radi. Claude Muzaffarning akkauntida hamma bo'limlarni ko'rib chiqdi va bitta test lidi bilan to'liq oqimni sinadi (lid "Ozim" — oxirida "Yo'qotildi / Boshqa / Spam — test lid", vazifasi yopildi). Mijoz ma'lumotlari ko'chirilmadi, faqat funksiyalar yozildi.
Qaror: to'rt bo'lak — S19 tezkor analitika (bog'lanish tezligi ish vaqtida, voronka samaradorligi, yo'qotish sabablari, tayyor filtrlar, tarix filtri, doimiy izoh, guruhlangan bildirishnomalar); S20 CSV/XLSX import (FB forma CSV ham); S21 oylik reja, reyting, davomat; S22 qo'ng'iroq skripti, etapni 30 soniyada qaytarish, yo'qotilganlar hovuzi. Tartib: S19 → S20 → S21 → S22.
Muqobillar (keyingi bosqichga qoldi, spec 13): telefoniya va qo'ng'iroqni AI baholash, Telegram/WhatsApp/Instagram inbox, AI yordamchi, komissiya/oklad/jarimalar, bir nechta voronka, hujjatlar. SalesGo'dagi kamchiliklar takrorlanmaydi: vaqt mintaqasi xatosi (vazifa 5 soat farq bilan ko'rsatildi), yopilgan lidda ochiq vazifa qolishi, etap o'zgarishida hech qanday tekshiruv yo'qligi.
Taxminlar (tasdiqlansin):
- Ish vaqti = smenalar birlashmasi (hozir 09:00–21:00), dushanba–shanba; yakshanba ish kuni emas.
- Reja — oy uchun, tasdiqlangan buyurtmalar (soni va summasi) bo'yicha; ish kunlari dushanba–shanba.
- Reytingda operator hamkasblarining ismi, soni va summasini ko'radi.
- Kechikish chegarasi — smena boshidan 10 daqiqa.
- Import: admin hamma xonaga, ish boshqaruvchi faqat o'z xonasiga; 5000 qatorgacha.
- Qaytarish oynasi 30 soniya; "Buyurtma chiqarildi"ga o'tish qaytarilmaydi (tasdiqlash oqimi bor).
- Yo'qotilganlar hovuzini faqat ish boshqaruvchi va admin ko'radi (telefon maxfiyligi, spec 9.6), operator — yo'q.
Ta'sir: spec AC-110 – AC-142; plan S19–S22.

### D-39 · 2026-11-30 · Ishlashga tayyor MVP: avval operator oynasi, SalesGo kabi qorong'i dizayn
Kontekst: Muzaffar hozirgi ekranlar "chala" ko'rinishini aytdi va amoCRM bilan SalesGo'ni aralashtirib, ishlashga tayyor MVP so'radi. Ko'rik: menyu faqat ikonkalar, bosh sahifa va global qidiruv yo'q, vazifalar ro'yxatida amal yo'q, sana maydonlari inglizcha, ayrim yozuvlar kesilgan.
Qaror:
- Avval faqat operator oynasi to'liq tayyorlanadi (S23), keyin boshqa rollar bosqichma-bosqich.
- Dizayn — SalesGo kabi qorong'i ("Tungi") standart: siyoh-ko'k fon (#0B1020) va yumshoq nurli gradient, kartalar #131A31, chegara #263055, matn #E9ECF8 / #98A1C4, asosiy rang "sedana guli" binafsha #7B6CFF, pul summalari faqat oltin #F2B84B. Shrift — Onest. "Yorug'" mavzu saqlanadi. SalesGo'ning brendi (logotipi, nomi, aynan ranglari) ko'chirilmaydi — faqat yo'nalish.
- Telefoniya va messenjerlar (Telegram/WhatsApp) — keyingi bosqich (spec 13, Q-02).
Muqobillar: hozirgi och dizaynni sayqallash — Muzaffar rad etdi; hamma rollarni birdaniga qayta qilish — rad etildi (avval operator).
Ta'sir: ui.md 3–6, spec AC-150 – AC-155, plan S23; operator kirgandan keyin `/` (bosh sahifa)ga tushadi.

## 5. Yangi qaror yozish formati

```
### D-37 · 2026-12-03 · <qisqa nom>
Kontekst: nima uchun qaror kerak bo'ldi.
Qaror: nima tanlandi.
Muqobillar: nimalar ko'rib chiqildi va nega tanlanmadi.
Ta'sir: qaysi fayllar/AC o'zgaradi.
```
