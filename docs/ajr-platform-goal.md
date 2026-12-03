# AJR maqsadi: operator uchun ixcham, ishonchli CRM

**Yo‘nalish:** yangi lidni yo‘qotmaslik, qayta qo‘ng‘iroqni unutmaslik, buyurtma qayerdaligini bilish va eski mijoz bilan tarixni saqlagan holda qayta ishlash. Interfeysda shu ishlarni tezlatmaydigan yangi bo‘lim yoki tugma qo‘shilmaydi.

**Chegara:** Lidlar va Baza alohida. Joriy jonli CRM o‘zgarmaydi. Har bir paket soxta ma’lumotli alohida brauzer sinovida tekshiriladi. Muzaffar tasdiqlamaguncha production deploy, merge yoki production migratsiya bo‘lmaydi.

## Audit: aniqlangan muammo va foydasi

| Ustuvorlik | Kuzatuv | Qabul qilish mezoni | Holat |
|---|---|---|---|
| **P0, tarix** | Mijoz kartasi tarixning eng eski 300 yozuvini olardi; ko‘p ishlangan kartada yangi izoh va harakatlar chiqmay qolardi (`src/features/leads/queries.ts`). | 350+ voqeada eng so‘nggi izoh ko‘rinishi, eski mahkamlangan izoh yo‘qolmasligi, qo‘ng‘iroqlar soni faqat ko‘rinadigan kesimga bog‘liq bo‘lmasligi. | **Sinov paketida tuzatildi.** Juda eski tarix uchun server sahifalash alohida ish. |
| **P0, yangi imkoniyat** | «Zakaz tasdiqlandi» savdo etapi, lekin u mijoz olganini bildirmaydi. | Operator mavjud tasdiqlangan buyurtmada «Jo‘natildi → Yetkazildi / Mijoz rad etdi / Qaytdi»ni qayd etadi. Rad yoki qaytimga sabab, tarixga kim/qachon va holat yoziladi. Summa va savdo etapi o‘zgarmaydi. Orqada qolgan tab yangi holatni bosib yozmaydi. | **Sinov paketida.** Eski buyurtmalarga holat taxmin qilinmaydi. |
| **P1, kundalik navbat** | Dashboard’da yangi lidlar sanog‘iga Baza ham kiradi, «Qo‘ng‘iroqni boshlash» esa Lidlar’ni ochadi; qolaversa, ro‘yxat odatda yangisidan boshlanadi. | Sanog‘idagi kartalar bosilganda aynan shu oqimda ko‘rinsin. Yangi etapdagi lidlarda eng uzoq kutgan birinchi. | **Sinov paketida tuzatildi.** |
| **P1, vazifalar** | Vazifalarning har toifasida faqat birinchi 150 tasi yuklanadi. Doskadagi vaqt ko‘chirish asosan sudrashga bog‘langan, aniq vaqt tanlanmaydi. | 151-vazifa yo‘qolmasin; klaviatura bilan ham aniq kun/vaqt tanlansin. Toshkent yarim tuni sinovdan o‘tsin. | Keyingi paket. |
| **P1, hisobot** | Hisobot Lidlar va Baza natijalarini aralashtiradi; yetkazilgan natija alohida o‘lchanmagan. | «Lidlar / Baza / Hammasi» filtrida ikkalasi ajralsin. Bugun tasdiqlangan buyurtma, bugun yetkazilgan buyurtma va shu davrda kelgan lidlar alohida sonlar. | Yetkazish holati kelishilgandan keyin. |
| **P1, lead qabul qilish** | Telefon yo‘q ayrim webhook so‘rovlari ulanish sinoviga o‘xshatilib, 200 bilan jim tugaydi; xizmatning voqea identifikatori takroriy yuborishni doim to‘xtatmaydi. | Haqiqiy sinov aniq belgilansin; to‘liq bo‘lmagan lidga ravshan xato; bir xil manba va voqea takrorlansa, avvalgi lid yopilganidan keyin ham ikkinchi lid yaratmasin. | Rejadagi himoya. Amaldagi integratsiyalarning formatlari avval tekshiriladi. |
| **P1, Excel** | Import takrorni oldindan tekshiradi, lekin shu paytda boshqa kanal o‘sha mijozni olib kirsa, import mavjud kartaga aralashishi mumkin. Koddan aniqlangan, jonli bazada takrorlanmadi. | Parallel import va webhook bir kartani ikki marta yaratmasin; eski karta sanasi, etapi va tarixiga import tegmasin. Sinov haqiqiy PostgreSQL’da. | Rejadagi himoya. |
| **P2, navigatsiya va eksport** | Vazifadan ochilgan karta ortga qaytganda ish boshlagan joyni har doim saqlamaydi; karta bo‘ylab yurishda 2 000, eksportda 20 000 chegara foydalanuvchiga har doim ravshan emas. | «Orqaga» vazifa yoki saqlangan filtrga qaytarsin. Chegaradan tashqarida ham sahifalash yoki aniq izoh bo‘lsin. | Keyin, real hajm bilan o‘lchab. |

## Funksiya tartibi

1. **Joriy:** tarix tuzatishi va ixcham yetkazish bloki. Test uchun mavjud demo Zakaz kartasida «Yetkazishni yangilash»ni bosing.
2. **Navbat:** Dashboard sanog‘i va boradigan sahifani tenglashtirish, vazifani aniq muddatga ko‘chirish, o‘tkazib yuborilgan lead haqida ROP’ga ko‘rinadigan nazorat. Yangi katta panel shart emas.
3. **Hisobot va Baza:** tasdiqlangan/yetkazilgan/rad/qaytgan natijalari, Lidlar va Baza kesimi, keyin haqiqatan yetkazilgan buyurtmalardan qayta sotuv segmentlari.
4. **Kafolat:** qabul kanallarining takrori, import parallel sinovi, eskidan-yangiga PG migratsiya va ikki marta xavfsiz ishlatish. Yetkazish tugmasi xabar, kuryer topshirig‘i, to‘lov yoki ombor harakatini avtomatik yubormaydi.

**Hozir ortiqcha:** yana bitta umumiy Kanban, alohida kuryer kabineti, AI’ning o‘zi mijozga yozishi, yangi bezak hisobotlari, partiya/omborni manbasi kelishilmasdan ulash. Kerakli ish tugmachasini qo‘shamiz, yana ish yaratadigan bo‘limni emas.

## Tasdiqlashdan oldin

- Alohida sinovda faqat soxta ma’lumotlar bo‘lishi kerak; asosiy manzil va main tarmog‘i o‘zgarmaydi.
- Operator boshqa operatorning ruxsat berilmagan buyurtmasini yangilay olmasligi kerak.
- True PostgreSQL’da eski sxemadan qo‘shimcha ustunlarga migratsiyani ikki marta sinash, eski va yangi sahifa ishlashini tekshirish. Vercel production *build* migratsiya boshlashi mumkin, shuning uchun build’ni ham oldindan ishga tushirmang.
- Oldingi **Baza sinovi** (GitHub #29) bu paketdan alohida. Birini tasdiqlash boshqasini avtomatik tasdiqlamaydi.
