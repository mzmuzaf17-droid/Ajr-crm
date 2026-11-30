# intent.md — Nima uchun quramiz

> Holat: **QORALAMA** · Tasdiqlaydi: AJR Sedana bosh direktori · Muallif: Muzaffar Mirxamidov · Sana: 2026-11-29 (G0 intervyusidan keyin yangilandi)
> Bu hujjat o'zgarmaydi (Claude Code unga tegmaydi). O'zgartirish kerak bo'lsa, Muzaffar qo'lda yangilaydi va qayta tasdiqlatadi.

## 1. Muammo (bir gapda)

Kuniga 1000 dan ortiq lid keladi, lekin hozirgi ERP'da lid qayerda turgani, kim qo'ng'iroq qilishi va qachon qilishi ishonchli ko'rinmaydi — shuning uchun lidlar yo'qoladi, qayta qo'ng'iroqlar oylab kechikadi va rahbar vaziyatni ko'rmaydi.

## 2. Hozirgi tizimning aniq og'riqlari (eski ERP tahlilidan, 2026-11-29)

1. Bir xil ko'rsatkich ikki ekranda har xil chiqadi (bonus, jarima, SIP holati).
2. "Jami" raqamlar faqat joriy sahifani sanaydi (oyda 127 ta buyurtma o'rniga "50").
3. Muddati o'tgan qayta qo'ng'iroqlar oylab hech kimga signal bermay turadi.
4. Bosh ekran pul haqida, ish haqida emas: "keyingi kimga qo'ng'iroq qilaman" yo'q.
5. Kanban minglab kartochkaga to'g'ri kelmaydi; ishlangan lidlar ustunda qolib ketadi.
6. Telefoniya holati chalkash ("SIP offline" va "Qo'ng'iroqqa tayyor" bir vaqtda).
7. Manzil erkin matnda aralashib ketgan.
8. Telefon raqamlar hamma joyda ochiq; kirish sahifasida standart parol yozilgan.
9. Interfeys tili aralash.
10. Hisobot faqat operator puli haqida: tezlik, konversiya, vykup yo'q.

## 3. Maqsad

**Uzoq maqsad:** yangi tizim eski ERP'ni to'liq almashtiradi. Bosqichma-bosqich hamma ish (lid, buyurtma, logistika, kuryer, ombor, oylik) shu tizimga o'tadi.

**MVP (birinchi bosqich):** bitta pilot xona (ish boshqaruvchi + uning operatorlari) uchun lidning **kelgan paytidan "Buyurtma chiqarildi" va ish boshqaruvchi tasdig'igacha** bo'lgan yo'lini yangi tizimda yopish. Logistika, kuryer va oylik hozircha eski ERP'da qoladi.

## 4. Muvaffaqiyat qanday o'lchanadi

Pilotdan oldin eski tizimda 1 hafta o'lchanadi, keyin pilot xona bilan solishtiriladi:

| Raqam | Maqsad |
|---|---|
| Yo'qolgan lidlar (24 soatda bitta ham qo'ng'iroq urinishi bo'lmagan) | **0** |
| Muddati 3 kundan oshgan qayta qo'ng'iroq, rahbar bilmagan holda | **0** |
| Lidgacha tezlik (ariza → birinchi qo'ng'iroq) | Birinchi o'lchovdan keyin belgilanadi |
| Bog'lanish darajasi, tasdiqlangan buyurtma summasi, eski mijoz ulushi, operator samaradorligi | Birinchi o'lchovdan keyin belgilanadi |

## 5. Qilmaymiz (MVP'da; keyingi bosqichlarda qo'shiladi)

Logistika, kuryer, BTS, vykup hisobi, oylik va bonus, mijozga SMS/Telegram yozish, qo'ng'iroq yozuvi va AI tahlil, AI yordamchi, ombor, reklama analitikasi, Ehson va Umra hisobi.

## 6. Cheklovlar

- Eski ERP ishlashda davom etadi; pilot unga xalaqit bermasligi kerak. Har bir lid faqat bitta tizimga tushadi.
- Quruvchi: bitta odam (Muzaffar) + Claude Code. Shuning uchun hamma narsa hujjatlashtiriladi va testlanadi.
- Stack: Next.js + Supabase + GitHub. Sinov — Vercel va Supabase bulutida (faqat soxta ma'lumot); haqiqiy ma'lumot — O'zbekistonda, Airnet serverida.
- Mijozlar bazasi — kompaniyaning eng qimmat aktivi: himoya bazaning o'zida (RLS) quriladi.
- Shaxsiy ma'lumotlar qonuni: haqiqiy ma'lumot O'zbekistondagi serverda saqlanadi; mijozdan rozilik matnini kompaniya yuristi tasdiqlaydi.

## 7. Tasdiq

| Kim | Qaror | Sana |
|---|---|---|
| Bosh direktor | ☐ Tasdiqlandi ☐ O'zgartirish kerak | |
