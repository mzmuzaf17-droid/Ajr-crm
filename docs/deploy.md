# Serverga chiqarish (C9)

Haqiqiy mijoz ma'lumoti faqat O'zbekistondagi serverda turadi. Sinov va demo — soxta ma'lumot bilan.

## 1. Server

- Ubuntu 24.04, kamida 2 CPU / 4 GB RAM / 40 GB SSD (bitta operator uchun yetadi).
- O'rnatish: Docker + Docker Compose, Caddy (HTTPS uchun).
- Domen: masalan `crm.ajr.uz` → server IP manziliga A yozuv.

## 2. Birinchi marta o'rnatish

```bash
git clone <repo> ajr-crm && cd ajr-crm
cp docker-compose.example.yml docker-compose.yml
openssl rand -base64 24 > db_password.txt          # baza paroli
cat > app.secrets <<EOF
DATABASE_URL=postgres://ajr_owner:$(cat db_password.txt)@db:5432/ajr
SESSION_SECRET=$(openssl rand -base64 48)
EOF
chmod 600 db_password.txt app.secrets
docker compose up -d --build
docker compose exec app node scripts/db-migrate.mjs            # jadvallar va qoidalar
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
git pull
docker compose up -d --build
docker compose exec app node scripts/db-migrate.mjs
```

Migratsiyalar faqat bir marta qo'llanadi (`app_private.schema_migrations`).

## 4. Zaxira nusxa

- `backup` xizmati har kuni soat 03:00 da `./backups/ajr-YYYY-MM-DD.dump` yozadi, 14 kun saqlaydi.
- Haftada kamida bir marta nusxani boshqa joyga ko'chiring (masalan, boshqa server yoki shifrlangan disk).
- Tiklash: `docker compose exec -T db pg_restore -U ajr_owner -d ajr --clean < backups/ajr-2026-12-01.dump`

## 5. Lid manbalarini ulash (C8)

Sozlamalar → "Lid manbalari" → yangi manba qo'shing. URL va token bir marta ko'rsatiladi.

| Manba | Qanday ulanadi |
|---|---|
| Sayt formasi | Forma `POST` qiladi: `name`, `phone`, ixtiyoriy `product`, `region`, `address`, `note`; tokenni `?token=` bilan |
| Facebook / Instagram | Zapier yoki Make: "New Lead" → Webhook (JSON) shu URL'ga, sarlavha `X-Ajr-Token` |
| Telegram bot | Bot kontakt yuborilganda JSON'ni shu URL'ga yo'naltiradi (`message.contact` tushunadi) |

Javoblar: `200 created` — yangi lid, `200 duplicate` — shu raqamning ochiq lidiga qo'shildi, `401` — token xato, `422` — telefon noto'g'ri.

## 6. Tekshiruv

- `https://crm.ajr.uz/api/health` → `{"ok":true,"demo":false}`
- Kirish → Dashboard ochiladi; test lid qo'shib, "Buyurtma" bilan tasdiqlang; Analitika'da ko'rinadi.

## 7. Vercel demo (sinov) — haqiqiy baza bilan

`DATABASE_URL` bo'lmasa, Vercel har bir serverda o'z vaqtinchalik bazasini ochadi: birinchi ochilish sekin, o'zgarishlar boshqa so'rovda "yo'qoladi". Barqaror demo uchun:

1. Vercel → loyiha **ajr-crm** → **Storage** → **Create Database** → **Neon (Postgres)** → bepul reja → loyihaga ulang (Production va Preview). `DATABASE_URL` o'zi qo'shiladi.
2. **Settings → Environment Variables**: `DEMO_SEED` = `1` (faqat soxta demo ma'lumot uchun; haqiqiy ishda qo'ymang).
3. **Deployments → Redeploy**. Build paytida jadvallar yaratiladi va bo'sh bazaga demo ma'lumot yuklanadi (`scripts/prebuild.mjs`).
4. Tekshirish: `/api/health` → `"demo": false`.

Funksiyalar mintaqasi: Vercel → Settings → Functions → **Function Region** — Neon bazasi turgan mintaqa bilan bir xil bo'lsin (Neon → Settings → Region). Hozir: `iad1` (Washington) va Neon US East. Bular bir joyda bo'lmasa, har so'rov okeanni kesib o'tadi va sahifalar sekinlashadi.
