# Serverga chiqarish (C9)

Haqiqiy mijoz ma'lumoti faqat O'zbekistondagi serverda turadi. Sinov va demo — soxta ma'lumot bilan.

## 1. Server

- Ubuntu 24.04, kamida 2 CPU / 4 GB RAM / 40 GB SSD (bitta operator uchun yetadi).
- O'rnatish: Docker + Docker Compose, Caddy (HTTPS uchun).
- Domen: masalan `crm.ajr.uz` → server IP manziliga A yozuv.

## 2. Birinchi marta o'rnatish

```bash
umask 077                                          # keyingi fayllarni faqat siz o'qiy olasiz
git clone <repo> ajr-crm && cd ajr-crm
mkdir -m 700 backups                               # zaxira nusxalar: ichida mijozlar ma'lumoti bor
cp docker-compose.example.yml docker-compose.yml
openssl rand -hex 24 > db_password.txt             # baza paroli (faqat harf va raqam: / belgisi baza manzilini buzadi)
cat > app.secrets <<EOF
DATABASE_URL=postgres://ajr_owner:$(cat db_password.txt)@db:5432/ajr
SESSION_SECRET=$(openssl rand -base64 48)
EOF
docker compose build
docker compose run --rm app node scripts/db-migrate.mjs        # jadvallar va qoidalar
docker compose up -d
docker compose exec app node scripts/create-user.mjs admin "Muzaffar" admin
docker compose exec app node scripts/create-user.mjs operator "Operator ismi" operator
```

`create-user` vaqtinchalik parolni bir marta ko'rsatadi — birinchi kirishda yangisi so'raladi.

Caddy (`/etc/caddy/Caddyfile`):

```
crm.ajr.uz {
  reverse_proxy 127.0.0.1:3000
}
```

## 3. Yangilash

```bash
docker compose exec -T backup sh -c 'pg_dump -Fc > /backups/ajr-$(date +%F)-yangilashdan-oldin.dump' &&
git pull &&
docker compose build &&
docker compose run --rm app node scripts/db-migrate.mjs &&     # yangi kod ishga tushishidan oldin
docker compose up -d
```

Buyruqlar `&&` bilan bog'langan: biri xato bersa, keyingisi ishlamaydi va eski versiya ishlab turaveradi. Yangilashdan
oldingi nusxaga qaytish kerak bo'lsa: avval eski kod (`git checkout <eski commit> && docker compose build`), keyin 4-bo'lim.

Migratsiyalar faqat bir marta qo'llanadi (`app_private.schema_migrations`).

Shu fayldagi 2, 3, 4 va 9-bo'lim buyruqlarini `bash scripts/check-image.sh` soxta ma'lumot bilan boshidan oxirigacha
bajarib tekshiradi (faqat Docker kerak, ishlab turgan tizimga tegmaydi). CI ham har PR'da shuni ishlatadi.

**Birinchi v2 o‘rnatish faqat AJR uchun ajratilgan bo‘sh bazada ishlaydi.**
Eski v1 yoki boshqa tizim ma'lumoti bo‘lsa, zaxira oling, v2'ni yangi bazaga
o‘rnating va ma'lumotlarni alohida, sinovdan o‘tgan import orqali ko‘chiring.
Tekshiruvni chetlab o‘tish uchun migratsiyani qo‘llangan deb qo‘lda belgilamang.

## 4. Zaxira nusxa

- `backup` xizmati har kuni soat 03:00 da `./backups/ajr-YYYY-MM-DD.dump` yozadi, 14 kun saqlaydi.
- Haftada kamida bir marta nusxani boshqa joyga ko'chiring (masalan, boshqa server yoki shifrlangan disk).
- Tiklash (yangi, bo'sh serverda avval `docker compose run --rm app node scripts/db-migrate.mjs`: u baza rollarini yaratadi, nusxada ular yo'q).

  **Avval diskni tekshiring**: `df -h` va `docker compose exec db psql -U ajr_owner -d postgres -l+`. Bo'sh joy baza hajmidan
  kamida 3 barobar ko'p bo'lsin. Ikkala baza bitta diskda turadi: disk to'lsa, jonli baza ham, sayt ham to'xtaydi.
  Shunday bo'lib qolsa, boshqa fayllardan (eski nusxalar, `docker image prune`) joy oching; bazaning o'z papkasiga (`pg_wal`) tegmang.

  ```bash
  n=$(date +%Y%m%d_%H%M%S) &&
  docker compose exec -T db createdb -U ajr_owner "ajr_yangi_$n" &&
  docker compose exec -T db pg_restore -U ajr_owner -d "ajr_yangi_$n" --exit-on-error --single-transaction < backups/ajr-2026-12-01.dump &&
  docker compose stop app &&
  docker compose exec -T db psql -U ajr_owner -d postgres -v ON_ERROR_STOP=1 -1 -c "alter database ajr rename to ajr_eski_$n" -c "alter database ajr_yangi_$n rename to ajr" &&
  docker compose run --rm app node scripts/db-migrate.mjs &&   # nusxadan keyin chiqqan migratsiyalar
  docker compose up -d
  ```

  Nusxa avval alohida bazaga tiklanadi, sayt esa ishlab turadi. **Nusxa buzuq chiqsa**, buyruq shu yerda to'xtaydi, jonli
  bazaga hech narsa bo'lmaydi: boshqa nusxa bilan qayta ishlating. Nom almashtirishda `is being accessed by other users`
  chiqsa (masalan, shu payt zaxira olinayotgan bo'lsa), hech narsa o'zgarmagan: `docker compose up -d` saytni qayta yoqadi, keyinroq urining.

  Hozirgi baza o'chmaydi, `ajr_eski_<sana_vaqt>` nomi bilan turadi: nusxadan keyin kelgan lidlar o'shanda. **Unga qaytish**
  (almashgandan keyin biror narsa noto'g'ri chiqsa; nomini `docker compose exec db psql -U ajr_owner -d postgres -l` ko'rsatadi):

  ```bash
  docker compose stop app &&
  docker compose exec -T db psql -U ajr_owner -d postgres -v ON_ERROR_STOP=1 -1 -c "alter database ajr rename to ajr_xato_$(date +%Y%m%d_%H%M%S)" -c 'alter database ajr_eski_<sana_vaqt> rename to ajr' &&
  docker compose up -d
  ```

  Eski bazani faqat saytda lidlar joyida ekanini ko'rgandan keyin va bir necha kun o'tgach o'chiring. Sayt ishlamay turganda hech qaysi bazani o'chirmang.

## 5. Lid manbalarini ulash (C8)

Sozlamalar → "Lid manbalari" → yangi manba qo'shing. URL va token bir marta ko'rsatiladi.

| Manba | Qanday ulanadi |
|---|---|
| Sayt formasi | Forma `POST` qiladi: `name`, `phone`, ixtiyoriy `product`, `region`, `address`, `note`, `lead_id`; tokenni `?token=` bilan. Tilda ariza raqamini (`tranid`) o'zi yuboradi |
| Facebook / Instagram | Zapier yoki Make: "New Lead" → Webhook (JSON) shu URL'ga, sarlavha `X-Ajr-Token`. `lead_id` maydoniga Facebook'ning Lead ID'sini qo'ying (Form ID yoki Ad ID emas): usiz takror yuborilgan ariza yangi hisoblanadi |
| Telegram bot | Bot kontakt yuborilganda JSON'ni shu URL'ga yo'naltiradi (`message.contact` tushunadi) |

Javoblar: `200 created` — yangi lid, `200 duplicate` — shu raqamning ochiq lidiga qo'shildi yoki shu ariza oldin kelgan, `200 test` — ulanish sinovi (ma'lumotsiz so'rov), `401` — token xato, `422 bad phone` — telefon noto'g'ri, `422 no phone` — telefon topilmadi: javobda kelgan maydonlar nomi yoziladi, telefon maydonini `phone` deb nomlang. Telefoni yo'q, noto'g'ri yoki CRM xatosi bilan qolgan ariza "Arizalar" ekranida kutadi (18.3). Telegram botda lid "kontakt yuborish" tugmasi orqali ochiladi; matn qilib yozilgan raqam "Arizalar"ga tushadi va bot `200 kept` oladi (`200 full` — ro'yxat to'lgan, saqlanmadi). Make'da xato ko'rinishi uchun HTTP modulida "Evaluate all states as errors" yoqilsin.

## 6. Tekshiruv

- `https://crm.ajr.uz/api/health` → `{"ok":true,"demo":false}`
- Kirish → Dashboard ochiladi; test lid qo'shib, "Buyurtma" bilan tasdiqlang; Analitika'da ko'rinadi.

## 7. Vercel demo (sinov) — haqiqiy baza bilan

`DATABASE_URL` bo'lmasa, Vercel har bir serverda o'z vaqtinchalik bazasini ochadi: birinchi ochilish sekin, o'zgarishlar boshqa so'rovda "yo'qoladi". Barqaror demo uchun:

1. Vercel → loyiha **ajr-crm** → **Storage** → **Create Database** → **Neon (Postgres)** → bepul reja → loyihaga faqat Production uchun ulang. Preview'ga jonli baza URL'ini bermang. `DATABASE_URL` o'zi qo'shiladi.
2. **Settings → Environment Variables**: `DEMO_SEED` = `1` (faqat soxta demo ma'lumot uchun; haqiqiy ishda qo'ymang).
3. **Deployments → Redeploy**. Faqat Production build jadvallarni yaratadi va demo ma'lumotni yuklaydi. Preview build bazaga migratsiya ham, demo ma'lumot ham yozmaydi (`scripts/prebuild.mjs`).
4. Tekshirish: `/api/health` → `"demo": false`.

Funksiyalar mintaqasi: Vercel → Settings → Functions → **Function Region** — Neon bazasi turgan mintaqa bilan bir xil bo'lsin (Neon → Settings → Region). Hozir: `fra1` va Neon Frankfurt (2026-12-24 gacha `iad1` va Neon US East). Bular bir joyda bo'lmasa, har so'rov okeanni kesib o'tadi va sahifalar sekinlashadi.

### Bazani boshqa mintaqaga ko'chirish (Frankfurt, 2026-12-24)

Yangi Neon bazasi loyihaga `CRM` prefiksi bilan ulanadi (Preview uni ishlatmaydi). Keyingi Production build
`next build`dan so'ng `scripts/db-move.mjs`ni bir marta ishlatadi: yangi bazada migratsiyalar, tuzilma
solishtiruvi, eski bazani faqat o'qish holatiga o'tkazish, bitta tranzaksiyada nusxa, har jadvalni solishtirish.
Xato bo'lsa build to'xtaydi, eski baza yana yozishga ochiladi va eski versiya ishlab turaveradi. Ko'chgach
`CRM_DATABASE_URL` ishlatiladi, eski baza (`DATABASE_URL`) faqat o'qish uchun zaxira. Eski deploy'ga qaytarish
(rollback) mumkin emas: u eski, yozib bo'lmaydigan bazani ochadi.
Sinov: `MOVE_TEST_ADMIN_URL=<vaqtinchalik Postgres> npx vitest run --project db tests/db/move.test.ts`.

## 8. Telefoniya (MicroSIP + SIP server) — D7

1. **Sozlamalar → Telefoniya**: havola turi (`sip:` — MicroSIP uchun) va raqam ko‘rinishini (SIP server qaysi formatni kutsa) tanlang, “Token yaratish”ni bosing. URL va tokenni nusxalang (token bir marta ko‘rinadi).
2. **Sozlamalar → Foydalanuvchilar → Tahrirlash**: har operatorga SIP serverdagi ichki raqamini yozing (masalan `101`).
3. **Operator kompyuterida MicroSIP**: Settings → “Handle sip:/tel:/callto: links” yoqilsin. Kartadagi yashil trubka MicroSIP’da raqamni teradi.
4. **SIP server** har qo‘ng‘iroqdan keyin POST yuboradi: `https://<crm>/api/telephony`, sarlavha `X-Ajr-Token: <token>`.
   Maydonlar: `call_id`, `ext`, `phone`, `direction` (in/out), `status` (answered/no_answer/busy/failed), `duration` (soniya), `recording_url`.
   Asterisk/FreePBX CDR nomlari ham qabul qilinadi: `uniqueid`, `src`, `dst`, `disposition`, `billsec`, `recordingfile` (to‘liq URL bo‘lsa).

   Asterisk misoli (`extensions_custom.conf`, qo‘ng‘iroq tugagach):
   ```
   exten => h,1,System(curl -s -m 5 -H "X-Ajr-Token: TOKEN" --data-urlencode "uniqueid=${UNIQUEID}" --data-urlencode "src=${CDR(src)}" --data-urlencode "dst=${CDR(dst)}" --data-urlencode "disposition=${CDR(disposition)}" --data-urlencode "billsec=${CDR(billsec)}" https://crm.example.uz/api/telephony &)
   ```
5. Natija: qo‘ng‘iroq mijoz kartasi tarixida (“Qo‘ng‘iroqlar” bo‘limi, yozuv bo‘lsa — tinglash). Operatorning o‘z lidiga chiquvchi qo‘ng‘iroqqa javob bo‘lmasa (yoki band) — lid avtomatik “Ko‘tarmadi” bo‘ladi (operator 3 daqiqa ichida o‘zi belgilagan bo‘lsa — ikki marta yozilmaydi). Bir xil `call_id` qayta kelsa — e’tiborsiz qoldiriladi.

### Lidlar va Baza savdo oqimlari

`20261207000000_separate_baza.sql` migratsiyasi kod chiqarilishidan oldin shu muhitning
bazasida qo‘llangan bo‘lishi kerak. Jonli baza bilan ishlaydigan joyda avval nusxa
oling; alohida Preview bazasini oldindan migratsiya qiling yoki demo snapshotdan
foydalaning. Preview build jonli bazaga migratsiya yozmaydi.

Avvalgi kartalar va buyurtmalar Lidlar bo‘limida o‘z holicha qoladi. Bazada
mijozni qo‘lda qo‘shish yoki **Eski xaridorlar** tarixidan **Qayta sotuvni boshlash**
orqali yangi karta ochiladi. Har bir savdo oqimida bir mijozga bittadan ochiq karta
bo‘lishi mumkin. Buyurtma tarixini bu jarayon ko‘chirmaydi yoki o‘chirmaydi.

### 3-dekabr relizi: Baza, operator himoyasi, kompyuter kartasi

Vercel Production build aynan shu relizning ikki migratsiyasini bitta
tranzaksiyada, ilova ishlatadigan `DATABASE_URL` orqali qo‘llaydi. Oldingi
migratsiyalar qayta ishlatilmaydi; kerakli eski yozuvlar yo‘q bo‘lsa build
to‘xtaydi. Bu reliz demo ma’lumot yozmaydi. Preview build bazaga yozmaydi.
`/api/health` yangi relizda `"release":"ajr-2026-12-03"` qaytaradi.

## 9. Jonli bazani O'zbekistondagi serverga ko'chirish

Hozir jonli baza Frankfurtda (Neon), ilova Vercel'da. Haqiqiy mijoz ma'lumoti O'zbekistondagi serverda turishi kerak.
Ko'chirishni Muzaffar boshlaydi: server, domen va ish to'xtaydigan vaqt (odatda bir necha daqiqa) kerak.

1. Server 2-bo'limdagidek o'rnatiladi, lekin `create-user` **ishlatilmaydi**: foydalanuvchilar eski bazadan keladi. Baza bo'sh bo'lmasa, skript to'xtaydi.
2. Serverdagi kod Vercel'dagi bilan bir xil bo'lsin (`git pull && docker compose build`): tuzilma farq qilsa, skript hech narsani o'zgartirmay to'xtaydi.
3. Operatorlar ishni to'xtatadi. Eski bazaning manzili: Vercel → Environment Variables → **`CRM_DATABASE_URL_UNPOOLED`** (`DATABASE_URL` emas: u AQSHdagi eskirgan baza). Manzil oxirida `sslmode=require` o'rniga `sslmode=verify-full` yozing. U qo'lda kiritiladi, faylga saqlanmaydi. Aloqa uzilsa ham buyruq to'xtab qolmasligi uchun avval `tmux` oching:

   ```bash
   read -rs OLD_DATABASE_URL && export OLD_DATABASE_URL
   ```

   Faqat shu qatorni bajaring, manzilni qo'ying va Enter bosing (ekranda ko'rinmaydi). Keyingi buyruqni birga nusxalamang: u manzil o'rniga o'qiladi, haqiqiy manzil esa parol bilan birga buyruqlar tarixida qoladi. Keyin:

   ```bash
   docker compose stop app &&
   docker compose run --rm -e OLD_DATABASE_URL app node scripts/db-move.mjs &&
   docker compose up -d
   ```

   Skript eski bazani faqat o'qish holatiga o'tkazadi, bitta tranzaksiyada nusxalaydi va har jadvalni solishtiradi. Xato bo'lsa, eski baza yana yozishga ochiladi va hamma avvalgidek ishlaydi. Ekranda `THE OLD DATABASE IS STILL READ-ONLY` chiqsa (eski bazagacha internet uzilgan), u hali yopiq: pastdagidek qiling.

   **Buyruq yarmida uzilsa** (server o'chdi, Ctrl+C, internet uzildi), eski baza yopiq qoladi: operatorlar saqlay olmaydi, arizalar kirmaydi. Shu buyruqni qayta ishlating: yangi bazada chala narsa qolmaydi. Ko'chirishdan voz kechsangiz, eski bazani qayta oching:

   ```bash
   docker compose run --rm -e OLD_DATABASE_URL app node scripts/db-move.mjs --reopen
   ```

   Ko'chirish tugagan bo'lsa, `--reopen` rad etiladi: ikkala baza ham yozuv olsa, mijozlar ikkiga bo'linadi. Baribir eskisiga qaytish kerak bo'lsa, shu yerdagi ilovani to'xtating va `--reopen --force` ishlating: ko'chgandan keyin yangi serverga yozilganlar eski bazada bo'lmaydi.

   Skript `Start with an empty new database` desa: `docker compose stop app`, keyin 4-bo'limdagidek joriy bazaning nomini o'zgartiring va bo'sh `ajr` oching (`docker compose exec db createdb -U ajr_owner ajr`).

   Oxirida: `unset OLD_DATABASE_URL`.
4. Yangi manzilda kirib ko'ring: lidlar soni, bugungi vazifalar, Analitika.
5. Yangi domenga o'tkaziladigan havolalar: Zapier/Make, sayt formasi, Telegram bot (5-bo'lim) va telefoniya (8-bo'lim). Tokenlar o'zgarmaydi. Eski manzilga kelgan ariza xato oladi, chunki eski bazaga yozib bo'lmaydi.
6. Vercel loyihasi to'xtatiladi (pause). Faqat baza havolasini uzish yetmaydi: sayt boshqa eski bazani yoki demo'ni ochadi. Ikkala Neon bazasi (Frankfurt va AQSH) bir necha kun zaxira bo'lib turadi, keyin o'chiriladi: ularda ham mijozlar ma'lumoti bor.
