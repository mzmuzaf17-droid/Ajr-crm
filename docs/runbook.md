# runbook.md — Ishga tushirish va favqulodda vaziyatlar

> Kim uchun: Muzaffar (va keyinchalik serverni boshqaradigan odam). Har bir bo'lim — bosqichma-bosqich.
> Arxitektura: Airnet VPS (4 CPU / 6 GB / 100 GB), Docker: `db` (Postgres 17) + `app` (Next.js standalone). D-34, D-35, D-36.

## 1. Birinchi o'rnatish (Airnet VPS)

1. VPS'ga Ubuntu 24.04, Docker va Docker Compose o'rnating (`apt install docker.io docker-compose-v2`).
2. Repo'ni serverga oling: `git clone https://github.com/mzmuzaf17-droid/Ajr-crm.git && cd Ajr-crm`.
3. Maxfiy fayllar (repoga tushmaydi):
   - `db_password.txt` — Postgres paroli (32+ tasodifiy belgi).
   - `app.secrets` — quyidagilar:
     ```
     DATABASE_URL=postgres://ajr_owner:<parol>@db:5432/ajr
     SESSION_SECRET=<48 ta tasodifiy belgi>
     CRON_SECRET=<32 ta tasodifiy belgi>
     NEXT_PUBLIC_SENTRY_DSN=<Sentry DSN, ixtiyoriy>
     ```
     Tasodifiy qiymat: `openssl rand -base64 36`.
4. `cp docker-compose.example.yml docker-compose.yml`, keyin `docker compose up -d --build`.
5. Migratsiyalar: `docker compose exec app node scripts/db-migrate.mjs` (seed **yo'q** — prod'da soxta ma'lumot bo'lmaydi).
6. Birinchi admin (bir marta, serverda):
   ```
   docker compose exec db psql -U ajr_owner -d ajr
   insert into public.profiles (full_name, phone_e164, role, must_change_password) values ('Ism Familiya', '+998XXXXXXXXX', 'admin', true) returning id;
   ```
   Parol xeshi: `docker compose exec app node -e "console.log(require('bcryptjs').hashSync('vaqtinchalik-parol', 10))"`, keyin
   `insert into app_private.credentials (profile_id, password_hash) values ('<id>', '<xesh>');`
   Admin kirib parolni almashtiradi va **darhol** 2 bosqichli kirishni yoqadi (`/mfa`).
7. HTTPS: nginx yoki Caddy orqali (Caddy eng oddiy: `ajr.example.uz { reverse_proxy 127.0.0.1:3000 }`).
8. Rejalashtirilgan ishlar: pg_cron yo'q bo'lsa, server crontab'iga:
   `* * * * * curl -fsS -X POST -H "Authorization: Bearer <CRON_SECRET>" https://ajr.example.uz/api/cron >/dev/null`
9. Tekshirish: `https://ajr.example.uz/api/health` → `{"ok":true,"demo":false}`.

## 2. Yangi versiyani o'rnatish

1. `git pull` (faqat `main`, CI yashil bo'lgan commit).
2. `docker compose up -d --build app`
3. `docker compose exec app node scripts/db-migrate.mjs` — faqat yangi migratsiyalarni qo'llaydi.
4. `/api/health` va bitta operator kirishini tekshiring.
Orqaga qaytarish: `git checkout <oldingi commit>` va 2-qadam. Migratsiyalar orqaga qaytarilmaydi — shuning uchun har migratsiya oldingi kod bilan ham ishlay oladigan qilib yoziladi.

## 3. Zaxira nusxa (spec 9.10)

- Har kecha 02:30 (crontab):
  `docker compose exec -T db pg_dump -U ajr_owner -Fc ajr > /backup/ajr-$(date +\%F).dump`
- Nusxa **boshqa joyga** (ikkinchi server yoki Airnet saqlash xizmati, O'zbekiston ichida) ko'chiriladi; 30 kunlik nusxa saqlanadi.
- **Oyiga bir marta tiklash sinovi** (natija shu faylning oxiridagi jadvalga yoziladi):
  ```
  docker run --rm -d --name ajr-restore -e POSTGRES_PASSWORD=x postgres:17-alpine
  docker cp /backup/ajr-<sana>.dump ajr-restore:/tmp/
  docker exec ajr-restore pg_restore -U postgres -d postgres --create /tmp/ajr-<sana>.dump
  docker exec ajr-restore psql -U postgres -d ajr -c "select count(*) from public.leads"
  docker rm -f ajr-restore
  ```

## 4. Favqulodda: yangi tizim ishlamay qoldi (spec 8.4)

Belgilar: `/api/health` 503, operatorlar kira olmaydi, Sentry'da ko'p xato.

1. **5 daqiqa ichida:** ish boshqaruvchiga qo'ng'iroq — operatorlar eski ERP'da ishlashni davom ettiradi.
2. **Arizalarni eski ERP'ga qaytarish:** pilot xona manbalarining (Tilda formalar, Make/Zapier) webhook manzilini eski ERP manziliga almashtiring:
   - Tilda: Sayt sozlamalari → Formalar → Webhook → eski URL.
   - Make/Zapier: ssenariydagi HTTP modul URL'ini eskisiga almashtiring.
   Yangi tizimdagi `Sozlamalar → Manbalar`da shu manbani "Faol emas" qiling (tizim qaytgach qayta yoqiladi).
3. Sababni toping: `docker compose logs --tail=200 app`, `docker compose ps`, disk (`df -h`), xotira (`free -m`).
4. Tez tuzatish: `docker compose restart app` (ilova), `docker compose restart db` (baza).
5. Tizim qaytgach: webhook'larni qayta yangi manzilga ulang; o'sha oraliqda eski ERP'ga tushgan arizalar eski ERP'da yopiladi (ikki tizimda bitta lid bo'lmasin — intent.md 6).

## 5. Kundalik nazorat

| Nima | Qayerda | Normal |
|---|---|---|
| Tizim ishlayapti | `/api/health` | `ok: true` |
| Xatolar | Sentry | yangi xato turi yo'q |
| Yo'qolgan lidlar (M2) | `/hisobot` | 0 |
| 3 kundan kechikkan qayta qo'ng'iroq | `/xona` → Diqqat | 0 |
| Disk | `df -h` | < 70% |
| Oxirgi zaxira | `/backup` | bugungi sana |

## 6. Kim kimga murojaat qiladi

| Holat | Birinchi | Keyin |
|---|---|---|
| Operator kira olmaydi / parol | Ish boshqaruvchi → Admin (`Sozlamalar → Xodimlar → Parolni tiklash`) | — |
| Ariza tushmayapti | Admin: `Sozlamalar → Manbalar`, Make/Tilda tarixi | Muzaffar |
| Tizim butunlay ishlamaydi | Muzaffar (4-bo'lim) | Airnet qo'llab-quvvatlash |
| Server/disk/tarmoq | Airnet qo'llab-quvvatlash | — |

## 7. Tiklash sinovlari jurnali

| Sana | Nusxa | Natija | Kim |
|---|---|---|---|
| | | | |
