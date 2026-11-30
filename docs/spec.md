# spec.md — AJR CRM: MVP texnik topshirig'i (TZ)

> Versiya 1.1 · 2026-11-29 · Holat: **QORALAMA** · G0 intervyusi natijalari kiritildi (`docs/decisions.md` D-24…D-32)
> Asos: `docs/intent.md` (nima uchun), reja hujjati va dizayn maketi ("B" variant).
> `[TAXMIN-Ann]` belgisi — hali tasdiqlanmagan standart qaror. 2026-11-29 intervyusidan keyin hammasi yopildi; ro'yxati va holati: `docs/decisions.md`.
> Har bir talabning ID'si bor (`AC-xx`). Testlar, commitlar va `docs/plan.md` shu ID'larga havola qiladi.

---

## 0. Qanday o'qish kerak

- **1–3** — chegara, atamalar, rollar.
- **4** — ma'lumotlar modeli (jadvallar, cheklovlar).
- **5** — etap mashinasi: lid bir holatdan boshqasiga qanday o'tadi. **Eng muhim bo'lim.**
- **6** — avtomatik qoidalar (taymerlar, dublikat, bildirishnomalar).
- **7** — ekranlar (batafsil ko'rinish: `docs/ui.md`).
- **8** — integratsiyalar. **9** — xavfsizlik. **10** — nofunksional talablar. **11** — metrikalar.
- **12** — qabul mezonlari (AC). **13** — chegaradan tashqari.

---

## 1. Chegara

**Ichida:** lid qabul qilish (Tilda, FB/IG formalar Zapier/Make orqali, qo'lda, kiruvchi qo'ng'iroqdan), xonaga yo'naltirish, eski mijozni aniqlash, ish boshqaruvchining qo'lda taqsimlashi, operator ish joyi (kanban/ro'yxat/navbat), lid kartochkasi (3 xil narxli savat, ichki chat, vazifalar, etaplar), buyurtmani ish boshqaruvchi tasdiqlashi, bildirishnomalar, rahbar paneli, barcha lidlar, sozlamalar, kunlik hisobot, audit.

**Tashqarida:** 13-bo'limga qarang.

**Uzoq maqsad:** yangi tizim kelajakda eski ERP'ni to'liq almashtiradi (D-33). MVP — birinchi bosqich; ma'lumotlar modeli va kod keyingi modullar (buyurtma, logistika, ombor, oylik) qo'shilishiga ochiq quriladi (14-bo'lim).

**Muhitlar:** sinov — Supabase Cloud + Vercel, faqat soxta ma'lumot; haqiqiy ma'lumot — O'zbekistonda, Airnet serverida (self-hosted Supabase + Next.js) (D-34).

**Pilot:** bitta xona. Shu xona uchun yoqilgan reklama manbalari faqat yangi tizimga ulanadi (`AC-81`).

## 2. Atamalar

| Atama | Ma'nosi | Kodda |
|---|---|---|
| Lid | Bitta mijozning bitta murojaati bo'yicha ish kartochkasi | `leads` |
| Mijoz | Telefon raqami bo'yicha bitta odam (bitta telefon = bitta mijoz) | `customers` |
| Ariza | Manbadan kelgan har bir xom murojaat (bir lidga bir nechta ariza tushishi mumkin) | `lead_applications` |
| Xona | Ish boshqaruvchi + uning operatorlari jamoasi | `rooms` |
| Ish boshqaruvchi | Xona rahbari, lidlarni qo'lda taqsimlaydi | role `manager` |
| Manba | Lid keladigan joy (landing, FB forma, qo'lda, kiruvchi qo'ng'iroq); har biri bitta xonaga bog'lanadi | `sources` |
| Partiya | Ish boshqaruvchi bitta bosishda bitta operatorga biriktirgan lidlar guruhi | `batches` |
| Etap | Lidning voronkadagi joyi | `leads.stage` |
| Vazifa | Lid bo'yicha keyingi qadam (qachon, kim, nima) | `tasks` |
| Savat | Lid bo'yicha tanlangan mahsulotlar va soni | `lead_items` |
| Narx turi | Savat qatorining narxi: Lid narxi (reklamadan kelgan yangi mijoz), Standart, Baza narxi (oldin olgan mijoz) yoki Qo'lda | `lead_items.price_kind` |
| Asl narx | Mahsulotning chegirmasiz narxi, faqat ma'lumot uchun | `products.list_price` |
| 1 lid xarajati | Reklamadan bitta lid olishning o'rtacha narxi (xona bo'yicha). Mahsulotning "Lid narxi" bilan adashtirmang | `rooms.lead_cost` |
| Smena | Operator ish vaqti: 1-smena 09:00–18:00, 2-smena 15:00–21:00 | `profiles.shift` |
| Eski mijoz | Telefoni bazada oldingi lid bilan bor mijoz | `dedup_result = 'returning_customer'` |
| Buyurtmani tasdiqlash | Ish boshqaruvchi "Buyurtma chiqarildi" lidni tekshirib tasdiqlaydi yoki operatorga qaytaradi | `leads.order_review` |
| ORD | Eski ERP'dagi buyurtma raqami | `leads.ord_number` |
| Xonasiz lid | Manbasi hech bir xonaga bog'lanmagan lid; adminga ko'rinadi | `leads.room_id is null` |

## 3. Rollar va huquqlar

| Harakat | Operator | Ish boshqaruvchi | Direktor | Admin |
|---|---|---|---|---|
| Lidlarni ko'rish | Faqat o'ziga biriktirilganlar | O'z xonasining barcha lidlari | Hamma xona (faqat o'qish) | Hammasi |
| Telefonni to'liq ko'rish | O'z lidining kartochkasida | O'z xonasida | Ha (faqat ko'rish) | Ha |
| Formadagi sog'liq javoblari | O'z lidida | O'z xonasida | Yo'q | Ha |
| Etap o'zgartirish, savat, vazifa, chat | O'z lidida | O'z xonasida | Yo'q | Ha |
| Lidni biriktirish / boshqa operatorga o'tkazish | Yo'q | O'z xonasida (sabab majburiy) | Yo'q | Ha |
| Yangi lid qo'shish | Ha (o'z xonasiga) | Ha (o'z xonasiga) | Yo'q | Ha (istalgan xonaga) |
| 1 lid xarajatini belgilash | Yo'q | O'z xonasi uchun | Yo'q | Ha |
| Savatda narx turini tanlash, qo'lda narx (eng past narxdan past emas) | O'z lidida | O'z xonasida | Yo'q | Ha |
| Buyurtmani tasdiqlash / qaytarish | Yo'q | O'z xonasida | Yo'q | Ha |
| Tasdiqlangan buyurtmani o'zgartirish | Yo'q | Yo'q | Yo'q | Ha (keyin logistika roli) |
| Sozlamalar (xona, xodim va smenasi, manba, mahsulot va narxlar, sabablar, jadval) | Yo'q | Yo'q | Yo'q | Ha |
| Eksport | Yo'q | Yo'q | Yo'q | Ha (jurnalga yoziladi) |
| Hisobot | Faqat o'zi | O'z xonasi | Hamma | Hamma |

Logistika va buxgalter rollari MVP'da yo'q. **Barcha cheklovlar bazada (RLS) quriladi**, ekranda yashirish yetarli emas.

## 4. Ma'lumotlar modeli

Umumiy qoidalar:
- Barcha jadvallar `public` sxemada, `id uuid default gen_random_uuid()`, `created_at timestamptz default now()`.
- Pul — `bigint`, so'mda, tiyinsiz. Vaqt — `timestamptz`, ko'rsatishda `Asia/Tashkent`.
- Har bir jadvalda RLS yoqilgan, standart holatda hamma narsa taqiqlangan; ruxsat faqat policy orqali.
- O'zgaradigan asosiy jadvallarda `updated_at` va `version int` (optimistik qulf uchun).
- Enum qiymatlari inglizcha (kod uchun), ekrandagi nomlar `docs/ui.md` lug'atida.

### 4.1 Jadvallar

**`rooms`** — xonalar
| Ustun | Turi | Izoh |
|---|---|---|
| name | text not null unique | "2-xona" |
| manager_id | uuid → profiles | Ish boshqaruvchi |
| lead_cost | bigint not null default 0 | 1 lid xarajati (reklamadan bitta lid olishning o'rtacha narxi); ish boshqaruvchi o'zgartiradi |
| is_pilot | boolean default false | |
| is_active | boolean default true | |

**`profiles`** — xodimlar (`id` = `auth.users.id`)
| Ustun | Turi | Izoh |
|---|---|---|
| full_name | text not null | |
| phone_e164 | text not null unique | `+998XXXXXXXXX` |
| role | enum `app_role`: operator, manager, director, admin | |
| room_id | uuid → rooms, null | operator va manager uchun majburiy |
| shift | enum `shift_kind`: morning, evening; null | Operator uchun majburiy. morning — 1-smena, evening — 2-smena (vaqtlari `app_settings.shifts`da) |
| work_status | enum: working, day_closed | default day_closed |
| must_change_password | boolean default true | |
| theme | enum: light, dark, system | default system |
| is_active | boolean default true | ishdan ketgan xodim — false |

**`work_sessions`** — "Ishdaman" / "Kun yopildi" oraliqlari (samaradorlik uchun): profile_id, started_at, ended_at null.

**`sources`** — lid manbalari
| Ustun | Turi | Izoh |
|---|---|---|
| name | text not null | "Landing /toxir" |
| kind | enum: tilda, form_webhook, manual, incoming_call | |
| public_key | text unique not null | URL'da ishlatiladigan tasodifiy kalit (taxmin qilib bo'lmaydigan, 24+ belgi) |
| secret_hash | text | Webhook tokeni xeshi (token o'zi faqat bir marta ko'rsatiladi) |
| room_id | uuid → rooms, null | null bo'lsa lid xonasiz bo'ladi |
| is_active | boolean default true | |

**`products`** — mahsulotlar (seed: AJR Qora Sedana, AJR MEN, AJR Women, AJR Kids, Estet, Omega)
| Ustun | Turi | Izoh |
|---|---|---|
| name | text unique not null | |
| list_price | bigint not null | Asl narx (1 dona), faqat ma'lumot uchun; savatda ishlatilmaydi |
| price_lead | bigint not null | Lid narxi (1 dona): reklamadan kelgan yangi mijoz uchun |
| price_standard | bigint not null | Standart narx (1 dona) |
| price_base | bigint not null | Baza narxi (1 dona): oldin olgan mijoz uchun |
| min_price | bigint not null | Eng past narx (1 dona): operator qo'lda bundan pastga tushira olmaydi. CHECK `min_price <= least(price_lead, price_standard, price_base)`. Barcha narxlarni faqat admin belgilaydi, har o'zgarish `audit_log`ga (D-24) |
| days_per_unit | int null | Kelajakdagi qayta sotuv/AI uchun; MVP'da ishlatilmaydi |
| sort | int | |
| is_active | boolean default true | |

**`refuse_reasons`** — rad sabablari (seed, admin o'zgartiradi): Qimmat · Hozir pul yo'q · Kerak emas, qiziqmaydi · Natijasiga ishonmaydi · Shifokor bilan maslahatlashadi · Oilasi bilan maslahatlashadi · Boshqa mahsulot ichyapti yoki allaqachon olgan · Sog'lig'i sabab icha olmaydi (homiladorlik, dori, allergiya) · Yetkazish shartlari to'g'ri kelmadi · Boshqa (`requires_note = true`). Ustunlar: name, requires_note, sort, is_active.

**`regions`**, **`districts`** — O'zbekiston viloyatlari (14 ta: Qoraqalpog'iston Respublikasi, Andijon, Buxoro, Farg'ona, Jizzax, Xorazm, Namangan, Navoiy, Qashqadaryo, Samarqand, Sirdaryo, Surxondaryo, Toshkent viloyati, Toshkent shahri) va ularning tumanlari. Tumanlar ro'yxati seed faylda; Claude ochiq rasmiy ro'yxatdan tayyorlaydi, Muzaffar ko'rib chiqadi (`Q-07`).

**`customers`** — mijozlar
| Ustun | Turi | Izoh |
|---|---|---|
| phone_e164 | text unique not null | Normallashtirilgan. **Ustun darajasida yopiq:** `revoke select (phone_e164) on customers from authenticated`; to'liq raqam faqat `get_full_phone(lead_id)` funksiyasi orqali (9.6) |
| phone_masked | text generated always as (...) stored | `+998 90 *** 45 67` — ro'yxatlar shundan oladi |
| full_name | text | |
| first_seen_at | timestamptz | |

**`lead_private`** — nozik ma'lumot (alohida jadval, chunki RLS ustunni emas, qatorni yopadi): lead_id (PK, → leads), form_answers jsonb (formadagi javoblar, shu jumladan sog'liq). RLS: faqat biriktirilgan operator, xona ish boshqaruvchisi, admin. Direktor ko'rmaydi.

**`leads`** — lidlar (asosiy jadval)
| Ustun | Turi | Izoh |
|---|---|---|
| customer_id | uuid → customers not null | |
| room_id | uuid → rooms null | null = xonasiz |
| source_id | uuid → sources | |
| assigned_to | uuid → profiles null | |
| assigned_at | timestamptz null | |
| batch_id | uuid → batches null | |
| stage | enum `lead_stage`: new, no_answer, callback, ordered, lost | default new |
| lost_kind | enum: refused, unreachable, spam, duplicate; null | stage = lost bo'lsa majburiy |
| refuse_reason_id | uuid → refuse_reasons null | lost_kind = refused bo'lsa majburiy |
| lost_note | text null | "Boshqa" sababida majburiy |
| duplicate_of | uuid → leads null | lost_kind = duplicate bo'lsa |
| full_name | text | Lid bo'yicha ism (mijozdan nusxa, tahrirlanadi) |
| region_id, district_id | uuid null | |
| street_address | text null | Ko'cha, uy |
| landmark | text null | Mo'ljal (ixtiyoriy) |
| product_interest | text null | Formadan kelgan mahsulot nomi |
| phone_invalid | boolean default false | Formadagi raqam normallashmagan |
| utm | jsonb null | utm_source, utm_campaign va h.k. |
| ord_number | text null | stage = ordered bo'lsa majburiy |
| order_total | bigint null | ordered bo'lganda savatdan hisoblanib muzlatiladi |
| order_review | enum `order_review`: pending, confirmed; null | stage = ordered bo'lsa majburiy. pending — ish boshqaruvchi tasdig'ini kutmoqda; confirmed — tasdiqlangan, faqat admin o'zgartiradi (D-25) |
| reviewed_by, reviewed_at | uuid → profiles, timestamptz null | Kim va qachon tasdiqladi |
| attempts_count | int default 0 | Qo'ng'iroq urinishlari soni |
| first_attempt_at | timestamptz null | Lidgacha tezlik uchun |
| no_answer_started_at | timestamptz null | Ko'tarmadi jadvali boshlangan vaqt |
| closed_at | timestamptz null | |
| last_activity_at | timestamptz | Navbatni tartiblash uchun |
| locked_by, locked_until | uuid, timestamptz null | Yumshoq qulf (6.9) |
| version | int default 1 | Optimistik qulf |

Cheklovlar (CHECK): `stage='lost' ⇔ lost_kind is not null`; `lost_kind='refused' ⇒ refuse_reason_id is not null`; `stage='ordered' ⇒ ord_number is not null and order_total > 0`; `(stage='ordered') = (order_review is not null)`; `assigned_to is not null ⇒ assigned_at is not null`.
Indekslar: `(room_id, stage)`, `(assigned_to, stage)`, `(customer_id, created_at desc)`, `(created_at)`, ochiq lidlar uchun qisman indeks `where stage in ('new','no_answer','callback')`.

**`lead_applications`** — har bir xom ariza
| Ustun | Turi | Izoh |
|---|---|---|
| lead_id | uuid → leads not null | |
| source_id | uuid → sources | |
| external_id | text null | Tilda `tranid`, FB `leadgen_id` va h.k. `unique(source_id, external_id)` — takroriy so'rov ikkinchi marta yozilmaydi |
| payload | jsonb not null | Xom ma'lumot |
| dedup_result | enum: new_customer, returning_customer | returning_customer — telefon bazada oldingi lid bilan bor (6.2) |
| received_at | timestamptz | |

**`lead_items`** — savat: lead_id, product_id, qty int (>0), price_kind enum (lead, standard, base, manual), unit_price bigint (qo'shilgan paytdagi narx; `manual` bo'lsa operator yozgan, `>= products.min_price`). `unique(lead_id, product_id)`.

**`batches`** — partiyalar: room_id, operator_id, created_by, lead_count, lead_cost_snapshot (o'sha paytdagi 1 lid xarajati).

**`tasks`** — vazifalar
| Ustun | Turi | Izoh |
|---|---|---|
| lead_id | uuid → leads not null | |
| kind | enum: callback, retry, reminder, check_order | retry — Ko'tarmadi jadvali avtomatik yaratadi |
| due_at | timestamptz not null | |
| assignee_id | uuid → profiles not null | |
| note | text null | |
| status | enum: open, done, canceled | |
| created_by | uuid null | null = tizim |
| done_at | timestamptz null | |
| due_notified_at, overdue_escalated_at | timestamptz null | Bildirishnoma bir marta yuborilishi uchun |

Bitta lidda bir vaqtda faqat bitta ochiq `callback` yoki `retry` vazifa bo'ladi (qisman unique indeks).

**`messages`** — ichki chat: lead_id, author_id, body text (1–2000 belgi), mentions uuid[] default '{}'.

**`notifications`**: user_id, kind enum (mention, lead_message, leads_assigned, task_due, callback_overdue, lead_reassigned, order_pending, order_rejected), lead_id null, actor_id null, payload jsonb, read_at null.

**`lead_events`** — lid tarixi (faqat qo'shiladi, o'zgarmaydi): lead_id, actor_id null (null = tizim), kind enum (created, application_attached, reopened, assigned, reassigned, stage_changed, call_attempt, task_created, task_done, task_canceled, cart_changed, price_changed, field_changed, ord_set, order_confirmed, order_rejected), data jsonb (from/to, sabab va h.k.).

**`audit_log`** — admin harakatlari: actor_id, action (export, role_changed, user_created, user_deactivated, source_created, price_changed, settings_changed), entity, entity_id, meta jsonb.

**`app_settings`** — kalit/qiymat: `no_answer_schedule` (masalan `["15m","1h","3h","next_day_10:00","daily_10:00"]`), `no_answer_max_days` (5), `shifts` (`{"morning":{"start":"09:00","end":"18:00"},"evening":{"start":"15:00","end":"21:00"}}`), `callback_overdue_days` (3), `ord_pattern` (`^ORD-\\d{3,}$`) (A02 va Q-05 tasdiqlandi).

### 4.2 Hisoblanadigan ko'rinishlar (view)

- `lead_health` — har bir ochiq lid uchun: `has_open_task`, `next_task_at`, `is_red` (6.6), `waiting_minutes` (biriktirilgan, lekin hali urinish yo'q).
- `operator_stats_today`, `operator_stats_month` — 7.5 dagi rahbar paneli ko'rsatkichlari.
- `batch_stats` — har bir partiya: soni, vaqti, ochiq qolgani, buyurtma bo'lgani, %, chiqarilgan summa, xarajat (`lead_count × lead_cost_snapshot`).
- `daily_metrics` — 11-bo'lim.

Barcha `view`lar `security_invoker = true` bilan yaratiladi (RLS chetlab o'tilmasin).

## 5. Etap mashinasi

### 5.1 Etaplar

| Kod | Ekranda | Turi |
|---|---|---|
| new | Yangi | ochiq (biriktirilgan bo'lsa ekranda "Biriktirildi" belgisi) |
| no_answer | Ko'tarmadi | ochiq |
| callback | Qayta qo'ng'iroq | ochiq |
| ordered | Buyurtma chiqarildi (+ holati: Tasdiq kutilmoqda / Tasdiqlandi) | yopiq (yutuq); tasdiq kutayotganini ish boshqaruvchi qaytarishi mumkin |
| lost | Yo'qotildi (+ turi: Rad etdi / Bog'lanib bo'lmadi / Spam / Dublikat) | yopiq |

Kanbanda 5 ta ustun: Yangi, Ko'tarmadi, Qayta qo'ng'iroq, Buyurtma chiqarildi, Yo'qotildi (A01 tasdiqlandi).

### 5.2 O'tishlar va shartlari

Barcha o'tishlar **bitta Postgres funksiyasi** orqali: `change_stage(p_lead_id uuid, p_to lead_stage, p_payload jsonb, p_version int)`. U bitta tranzaksiyada: huquqni tekshiradi, shartni tekshiradi, lidni yangilaydi, vazifalarni yopadi/yaratadi, `lead_events`ga yozadi, kerakli bildirishnomani yaratadi. Ekran bu funksiyani chetlab lid holatini o'zgartira olmaydi (ustunlar to'g'ridan-to'g'ri `update` uchun yopiq). Buyurtmani tasdiqlash va qaytarish — `review_order(p_lead_id uuid, p_decision text, p_payload jsonb, p_version int)`, xuddi shu qoidalar bilan. Tasdiqlangan (`order_review = 'confirmed'`) lidda etap, savat va maydonlar operator va ish boshqaruvchi uchun yopiq (baza rad etadi).

| Qayerdan → qayerga | Shart (bajarilmasa — xato, hech narsa o'zgarmaydi) | Avtomatik natija |
|---|---|---|
| har qanday ochiq → no_answer | — | `attempts_count + 1`; birinchi marta bo'lsa `no_answer_started_at = now()`; jadval bo'yicha keyingi `retry` vazifa yaratiladi (6.3) |
| har qanday ochiq → callback | `due_at` berilgan va kelajakda; operator smenasi ichida bo'lmasa ogohlantirish (bloklamaydi) | Eski ochiq callback/retry vazifa `canceled`; yangi `callback` vazifa `due_at` vaqtiga, mas'ul — biriktirilgan operator |
| har qanday ochiq → ordered | Tekshiruv ro'yxati to'liq: ism, to'g'ri telefon, viloyat, tuman, ko'cha/uy, savatda ≥1 mahsulot, ORD raqami `ord_pattern`ga mos | `order_total = Σ(qty × unit_price)` muzlatiladi; barcha ochiq vazifalar `canceled`; `closed_at = now()`; `order_review = 'pending'`; xona ish boshqaruvchisiga `order_pending` bildirishnomasi |
| har qanday ochiq → lost/refused | `refuse_reason_id`; sabab "Boshqa" bo'lsa `lost_note` (≥3 belgi) | Ochiq vazifalar `canceled`; `closed_at` |
| har qanday ochiq → lost/unreachable | `attempts_count ≥ 1` | Ochiq vazifalar `canceled`; `closed_at` |
| har qanday ochiq → lost/spam | `attempts_count ≥ 1` (eski tizimdagi foydali qoida) | Ochiq vazifalar `canceled`; `closed_at` |
| har qanday ochiq → lost/duplicate | `duplicate_of` — xuddi shu mijozning boshqa lidi | Ochiq vazifalar `canceled`; `closed_at` |
| ordered (pending) → ordered (confirmed) — "Tasdiqlash" | Faqat xona ish boshqaruvchisi yoki admin | `order_review = 'confirmed'`, `reviewed_by/at`; `order_confirmed` hodisasi. Shundan keyin lidni faqat admin o'zgartiradi |
| ordered (pending) → callback — "Qaytarish" | Faqat xona ish boshqaruvchisi yoki admin; sabab (≥3 belgi) va `due_at` majburiy | `order_review = null`, `order_total = null`, `closed_at = null`; o'sha operatorga `callback` vazifa `due_at` vaqtiga; `order_rejected` hodisasi va operatorga bildirishnoma |
| lost → no_answer ("Qayta ochish") | Faqat biriktirilgan operator yoki ish boshqaruvchi; sabab yoziladi | `closed_at = null`; `retry` vazifa now+15 daqiqa |
| ordered → boshqa har qanday etap (yuqoridagilardan tashqari) | Taqiqlangan: tasdiq kutayotganini faqat ish boshqaruvchi qaytaradi, tasdiqlanganini faqat admin o'zgartiradi | — |
| ochiq etaplar orasida orqaga (masalan, callback → no_answer) | — | Odatdagi qoidalar |

Lid yopilganda uning **barcha ochiq vazifalari avtomatik yopiladi** (`AC-36`).

### 5.3 Ekrandagi xatti-harakat (qisqacha; batafsil `docs/ui.md`)

- Chat tepasida voronka chizig'i: Yangi → Ko'tarmadi → Qayta qo'ng'iroq → Buyurtma chiqarildi; yonida "Yo'qotildi ▾" tugmasi. Tor ekranda (< 768px) chiziq bitta "Etap ▾" tugmasiga yig'iladi.
- "Qayta qo'ng'iroq" bosilganda darhol o'tmaydi: kun + soat oynasi ochiladi. Soat tugmalarida operatorning shu soatdagi ochiq vazifalari soni ko'rinadi (5+ — qizil, 0 — yashil).
- "Buyurtma chiqarildi" bosilganda: tekshiruv ro'yxati to'liq bo'lsa — darhol o'tadi; bo'lmasa — yetishmagan maydonlar shu oynaning o'zida to'ldiriladi.
- "Yo'qotildi ▾" menyusi: Rad etdi (sabab majburiy), Bog'lanib bo'lmadi, Spam yoki noto'g'ri raqam, Dublikat. Yo'qotilgan lidda "Qayta ochish".
- Kanbanda kartochkani boshqa ustunga sudrash mumkin (D-29): tashlanganda kartochka ichidagi oyna ochiladi (Qayta qo'ng'iroq — kun va soat, Buyurtma — tekshiruv ro'yxati, Yo'qotildi — tur va sabab). Oyna tasdiqlanmaguncha etap o'zgarmaydi; bekor qilinsa kartochka joyiga qaytadi. "Buyurtma chiqarildi" ustunidagi kartochkalarni sudrab bo'lmaydi.
- "Buyurtma chiqarildi" lidda "Tasdiq kutilmoqda" (to'q sariq) yoki "Tasdiqlandi" (yashil) belgisi. Ish boshqaruvchiga "Tasdiqlash" va "Qaytarish" tugmalari ko'rinadi; operatorda o'zgartirish tugmalari o'chiq.

## 6. Avtomatik qoidalar

### 6.1 Lid qabul qilish va xonaga yo'naltirish
- Ariza `ingest_application(source_public_key, external_id, payload)` funksiyasi orqali kiradi (8.1).
- Telefon `+998XXXXXXXXX` ko'rinishiga keltiriladi (6.8). Noto'g'ri telefon bo'lsa ham lid yaratiladi, lekin `leads.phone_invalid = true` va ekranda ogohlantirish. Formadagi javoblar `lead_private.form_answers`ga yoziladi.
- Manba xonaga bog'langan bo'lsa — lid shu xonaga, `stage = new`, `assigned_to = null` (taqsimlanmagan ro'yxat). Bog'lanmagan bo'lsa — `room_id = null` (adminning "Xonasiz lidlar" ro'yxati).
- Qo'lda yoki kiruvchi qo'ng'iroqdan ochilgan lid — uni ochgan xodimning xonasiga; operator ochsa — darhol o'ziga biriktiriladi.

### 6.2 Eski mijoz (D-27)
- Avtomatik qo'shish yoki qayta ochish yo'q: har bir ariza (idempotent takrordan tashqari) **yangi lid** ochadi va manba xonasining taqsimlanmagan ro'yxatiga tushadi.
- Telefon bazada oldingi lid bilan bor bo'lsa — `dedup_result = 'returning_customer'`. Ish boshqaruvchi ro'yxatida "Eski mijoz" belgisi va qisqa ma'lumot: oldingi lidlar soni, oxirgisi qachon, kimda, natijasi (etap/sabab, buyurtma summasi). Boshqa xonadagi lidlar bo'yicha faqat soni va sanasi ko'rinadi.
- Nima qilishni ish boshqaruvchi o'zi hal qiladi (har xonada o'z tartibi): istalgan operatorga biriktiradi (masalan, oldingi operatorga) yoki "Dublikat" deb yopadi (`lost/duplicate`, `duplicate_of` — oldingi lid). Tizim avtomatik qoida qo'llamaydi.
- Lid biriktirilgach, operator kartochkada "Oldingi murojaatlar"ni ko'radi (sana, operator, natija).
- Qo'lda kiritishda tekshiruv `check_duplicate(phone)` funksiyasi orqali: u faqat "bor/yo'q", oxirgi lidning mas'ul ismi va sanasini qaytaradi, boshqa ma'lumot bermaydi; faqat `authenticated`ga ochiq (`anon`ga hech qachon).
- Bir xil `(source_id, external_id)` ikkinchi marta kelsa — hech narsa yaratilmaydi, 200 qaytariladi (idempotentlik).

### 6.3 Ko'tarmadi jadvali (A03 tasdiqlandi)
- Har "Ko'tarmadi" belgilanganda keyingi urinish vazifasi `no_answer_schedule` bo'yicha qo'yiladi: 1-urinishdan keyin +15 daq, 2-dan +1 soat, 3-dan +3 soat, 4-dan ertasi kun 10:00, keyin har kuni 10:00.
- Vaqt mas'ul operatorning smenasidan tashqariga tushsa — uning keyingi smenasi boshiga suriladi (1-smena 09:00–18:00, 2-smena 15:00–21:00; masalan, 2-smena operatori uchun "ertasi 10:00" → ertasi 15:00). Operator biriktirilmagan bo'lsa — umumiy oraliq 09:00–21:00 (D-26).
- Operator vaqtni qo'lda o'zgartira oladi (vazifani ko'chirish).
- `no_answer_started_at`dan 5 kun o'tib ham bog'lanilmagan bo'lsa → tizim lidni `lost/unreachable` qiladi (`actor = null`, sababi tarixda).

### 6.4 Qayta qo'ng'iroq
- Vazifa vaqti kelganda lid operator navbatining eng tepasiga chiqadi va `task_due` bildirishnomasi yuboriladi (bir marta).
- `callback_overdue_days` (3) kun kechiksa → xona ish boshqaruvchisiga `callback_overdue` bildirishnomasi (bir marta) va rahbar panelining "Diqqat" ro'yxatiga tushadi. Ish boshqaruvchi lidni sabab bilan boshqa operatorga o'tkaza oladi.

### 6.5 Taqsimlash
- Faqat ish boshqaruvchi (o'z xonasida) yoki admin biriktiradi. Avtomatik taqsimlash yo'q.
- `work_status = day_closed` yoki `is_active = false` bo'lgan operatorga biriktirib bo'lmaydi.
- Bir bosishda biriktirilgan lidlar bitta `batch` bo'ladi (`lead_cost_snapshot` = xonaning shu paytdagi `lead_cost`). 1 ta lid bo'lsa ham partiya hisoblanadi (A10 tasdiqlandi).
- Biriktirilgan lid boshqa operatorga **avtomatik o'tmaydi**. O'tkazishni faqat ish boshqaruvchi/admin qiladi, sabab majburiy, tarixga yoziladi, eski va yangi operatorga bildirishnoma.
- "Operator ketdi": ish boshqaruvchi uning barcha ochiq lidlarini bitta amal bilan boshqa operator(lar)ga o'tkazadi.

### 6.6 "Keyingi qadam yo'q" (qizil) qoidasi
- `is_red = true`, agar lid ochiq, biriktirilgan, `stage <> 'new'` va ochiq vazifasi yo'q.
- Qizil lid kanbanda qizil hoshiya bilan, kartochkada qizil ogohlantirish bilan, rahbar panelida "Diqqat" ro'yxatida ko'rinadi.
- `stage = 'new'` va biriktirilgan lid uchun kutish vaqti (`waiting_minutes`) ko'rsatiladi.

### 6.7 Bildirishnomalar
| Hodisa | Kimga |
|---|---|
| Chatda `@belgilash` | Belgilangan xodim(lar) |
| Lid chatiga yangi xabar | Mas'ul operator (agar muallif o'zi bo'lmasa), belgilanmagan bo'lsa ham |
| Lidlar biriktirildi | Operator ("5 ta yangi lid") |
| Vazifa vaqti keldi | Vazifa mas'uli |
| Qayta qo'ng'iroq 3 kun kechikdi | Xona ish boshqaruvchisi |
| Lid boshqa operatorga o'tkazildi | Eski va yangi operator |
| Buyurtma chiqarildi (tasdiq kutmoqda) | Xona ish boshqaruvchisi |
| Buyurtma qaytarildi | Mas'ul operator |

Faqat CRM ichida: tepadagi qo'ng'iroqcha + o'qilmaganlar soni + yangi kelganda qisqa ovoz (brauzer tab ochiq bo'lsa). Push, SMS, Telegram yo'q.

### 6.8 Telefon raqami
- Kiritishda qabul qilinadi: `+998 90 123 45 67`, `998901234567`, `901234567`, `90-123-45-67`, qavslar va bo'shliqlar bilan.
- Saqlash: E.164 `+998` + 9 raqam. Boshqa davlat raqami — xato (MVP).
- Ro'yxat, kanban, bildirishnoma, hisobotlarda: `+998 90 *** 45 67`. To'liq raqam faqat 3-bo'limdagi huquq bo'lsa, lid kartochkasida.

### 6.9 Bir vaqtda tahrirlash
- Kartochka ochilganda `locked_by = men`, `locked_until = now()+2 daq`, sahifa ochiq turganda har 60 soniyada yangilanadi.
- Boshqa xodim ochsa, "Dilnoza hozir shu kartochkada ishlayapti" yozuvi chiqadi va o'zgartirish tugmalari o'chadi; ish boshqaruvchi "Baribir ochish" qila oladi (tarixga yoziladi).
- Har bir o'zgartiruvchi funksiya `p_version` qabul qiladi; mos kelmasa — "Kartochka yangilandi, qayta yuklang" xatosi.

## 7. Ekranlar

Barcha matnlar o'zbek (lotin) tilida. Dizayn tizimi va har ekran tafsiloti: `docs/ui.md`.

| # | Yo'l (route) | Kim uchun | Asosiy narsa |
|---|---|---|---|
| 7.1 | `/kirish` | Hamma | Telefon + parol. Standart parol yo'q. |
| 7.2 | `/parol` | Birinchi kirgan xodim | Yangi parol (≥ 10 belgi) majburiy |
| 7.3 | `/mijozlar` | Operator | Kanban / Ro'yxat / Navbat; "Ishdaman / Kun yopildi" |
| 7.4 | `/lid/[id]` | Operator, ish boshqaruvchi, admin | Chap ~20%: mijoz, telefon tugmasi, ma'lumotlar, savat. O'ng ~80%: etap chizig'i, qo'ng'iroq xulosasi uchun joy, ichki chat va tarix, vazifa. Tepada lidlar orasida o'tish |
| 7.5 | `/xona` | Ish boshqaruvchi | Taqsimlanmagan lidlar (kutish vaqti va "Eski mijoz" belgisi bilan), tasdiq kutayotgan buyurtmalar, operator kartochkalari, "Diqqat" ro'yxati, 1 lid xarajati |
| 7.6 | `/lid/yangi` | Operator, ish boshqaruvchi, admin | Qo'lda yoki kiruvchi qo'ng'iroqdan lid; telefon darhol dublikatga tekshiriladi |
| 7.7 | `/lidlar` | Ish boshqaruvchi (o'z xonasi), direktor, admin | Filtr: etap, manba, operator, sana; telefon bo'yicha qidiruv; "Jami" butun filtr bo'yicha |
| 7.8 | `/xonasiz` | Admin | Xonasiz lidlar, xonaga yuborish |
| 7.9 | `/sozlamalar/*` | Admin | Xonalar, xodimlar (rol, xona, smena), manbalar (webhook URL va token), mahsulotlar va narxlar (asl, lid, standart, baza, eng past), rad sabablari, jadval sozlamalari |
| 7.10 | `/hisobot` | Ish boshqaruvchi, direktor, admin | 11-bo'limdagi metrikalar, kun/xona/operator kesimida |
| 7.11 | Bildirishnomalar paneli | Hamma | Har sahifa tepasida qo'ng'iroqcha; "Hammasi / Meni belgilashgan / Vazifalar" |

### 7.3 Mijozlarim (operator)
- **Navbat** (standart ko'rinish): yuqorida vaqti kelgan va o'tib ketgan vazifali lidlar (eng eskisi birinchi), keyin yangi biriktirilganlar (eng eskisi birinchi), keyin qolgan ochiq lidlar. Katta "Keyingi lid" kartochkasi.
- **Kanban**: 5 ustun (5.1). Kartochkada: ism, yashirin telefon, mahsulot, keyingi qadam vaqti, qizil belgi. Ustunda faqat oxirgi 7 kun yopilganlar (eskisi — ro'yxatda filtr bilan). Kartochkani boshqa ustunga sudrash mumkin, lekin etap faqat ochilgan oynada tasdiqlangach o'zgaradi (5.3, D-29).
- **Ro'yxat**: jadval, keyingi qadam bo'yicha tartiblangan, sahifalash serverda, "Jami" butun filtr bo'yicha.
- Tepada: "Ishdaman / Kun yopildi" almashtirgichi, bugungi ko'rsatkichlar (qo'ng'iroq urinishlari, buyurtmalar soni, buyurtma summasi — tasdiqlangan va tasdiq kutayotgan).
- **Qidiruv va filtr (S18, D-37):** Kanban va Ro'yxat ustida qidiruv (ism yoki to'liq telefon raqami) va filtrlar: etap, manba, sana (dan–gacha), teg. Operator joriy filtrni nom bilan saqlaydi ("Saqlangan filtrlar", ko'pi bilan 10 ta, faqat o'zi ko'radi), bir bosishda qo'llaydi va o'chiradi. Lid shu ko'rinishdan ochilsa, kartochkadagi `‹ ›` aynan shu filtr va tartib bo'yicha yuradi.
- **Kanban ustuni (S18):** sarlavhada soni va summasi. Summa: ochiq etaplarda savat summasi (`cart_total`), "Buyurtma chiqarildi"da buyurtma summasi (`order_total`), "Yo'qotildi"da summa ko'rsatilmaydi. Soni ham, summasi ham butun filtr bo'yicha, `v_leads`dan.
- **Kanban kartochkasi (S18):** etapda turgan vaqt ("3 soat", "2 kun" — `stage_changed_at`dan) va lid teglari.
- **Teglar (S18):** admin sozlamalarda teg yaratadi (nom, rang, faol). Lidni o'zgartira oladigan xodim (5.3 huquqlari) kartochkada teg qo'yadi yoki olib tashlaydi; har o'zgarish `lead_events`ga (`tags_changed`). Teglar kanban kartochkasida, ro'yxatda va lid kartochkasida ko'rinadi.

### 7.4 Lid kartochkasi (asosiy ekran)
- **Tepa panel:** "← Mijozlarim", `‹ 3 / 46 ›` (joriy ko'rinish va filtr bo'yicha oldingi/keyingi lid), keyingi lid nomi, qidiruv, qo'ng'iroqcha, o'z holati.
- **Chap ustun (~20%):**
  - Ism, telefon (huquqqa qarab to'liq/yashirin), mas'ul operator.
  - "Qo'ng'iroq qilish" — `callto:+998...` havola; bosilganda `call_attempt` hodisasi yoziladi.
  - Ma'lumotlar: viloyat, tuman, ko'cha/uy, mo'ljal, manba, formadagi javob, lid kelgan vaqt, ORD, oldingi murojaatlar. Maydonlar joyida tahrirlanadi.
  - Savat: "+ Mahsulot" oynasi (6 mahsulot plitkasi, son, birdaniga bir nechtasini tanlash), qator: nomi, narx turi (Lid narxi / Standart / Baza narxi / Qo'lda), `narx × son`, `−/+`, qator summasi; "Jami" va "N xil · M dona". Operator har mahsulot uchun narx turini o'zi tanlaydi (oldindan tanlangan tur yo'q, tanlamaguncha qator saqlanmaydi) yoki "Qo'lda" narx yozadi; qo'lda narx `min_price`dan past bo'lsa — "Narx eng past narxdan kam bo'lishi mumkin emas" xatosi. Narx o'zgarishi tarixga yoziladi (`price_changed`), sabab so'ralmaydi. Asl narx savatda ko'rsatilmaydi (D-24).
- **O'ng qism (~80%):**
  - Bo'limlar: Chat · Qo'ng'iroqlar · Vazifalar.
  - Etap chizig'i + "Yo'qotildi ▾" (5.3).
  - "Oxirgi qo'ng'iroq" va "Qisqa xulosa" bloki uchun **joy qoldiriladi**: MVP'da "Qo'ng'iroq yozuvlari telefoniya ulangandan keyin shu yerda ko'rinadi" degan bo'sh holat (A22 tasdiqlandi).
  - Lenta: tizim yozuvlari (kulrang pufak: lid keldi, etap o'zgardi, vazifa qo'shildi), o'z xabarlarim o'ngda, boshqalarniki chapda avatar va ism bilan, `@ism` ajratib ko'rsatiladi, "bildirishnoma ketdi · o'qildi".
  - Pastda: faol vazifa sariq chiziqda ("Bajarildi", "Ko'chirish") yoki qizil "Keyingi qadam yo'q" ogohlantirishi; yozish oynasi: "Chat" (xabar, `@` bilan belgilash) va "Vazifa" (turi, qachon: 30 daq / bugun / ertaga, soat, mas'ul, izoh).

### 7.5 Rahbar paneli (ish boshqaruvchi)
- **1 lid xarajati**: joriy qiymat va "O'zgartirish".
- **KPI**: bugun kelgan lidlar, taqsimlanmagan, qizil lidlar, tasdiq kutayotgan buyurtmalar, bugungi tasdiqlangan summa.
- **Taqsimlanmagan lidlar**: kutish vaqti va "Eski mijoz" belgisi (6.2) bilan, eng eskisi tepada; belgilash (checkbox), operator tanlash (faqat "Ishdaman" holatidagilar), "N ta lidni biriktirish".
- **Tasdiq kutayotgan buyurtmalar**: operator, mijoz, savat tarkibi va summasi, ORD, kutish vaqti; "Tasdiqlash" va "Qaytarish" (sabab + qayta qo'ng'iroq vaqti).
- **Operator kartochkalari** (har biri): holat (ishda / kun yopildi), smena, faol lidlar soni, **buyurtma summasi va soni** (bugun / oy, faqat tasdiqlangan; operator reklama lididan tashqari eski mijozlar bilan ham ishlagani uchun asosiy ko'rsatkich — summa, D-28), tasdiq kutayotganlar soni, **oxirgi partiya**: soni, qachon, ochiq qolgani, buyurtma bo'lgani (%), chiqargan summasi, partiya xarajati (`soni × 1 lid xarajati`) summaga yonma-yon.
- **Diqqat talab qiladi**: 3 kundan kechikkan qayta qo'ng'iroqlar, qizil lidlar, 30 daqiqadan ortiq kutayotgan taqsimlanmagan lidlar.
- **O'tkazish**: bitta yoki bir nechta lidni sabab bilan boshqa operatorga; "Operator ketdi" — barcha ochiq lidlarini.
- Ekran jonli yangilanadi (Realtime).

## 8. Integratsiyalar

### 8.1 Kiruvchi webhook
- `POST /api/inbound/[sourcePublicKey]` (Next.js Route Handler, Node runtime).
- Token: `X-AJR-Token` sarlavhasida yoki `token` parametrida; `sources.secret_hash` bilan doimiy vaqtli taqqoslash. Noto'g'ri bo'lsa 401, hech narsa yozilmaydi.
- Qabul qilinadigan format: `application/x-www-form-urlencoded` (Tilda) va `application/json` (Zapier/Make, FB/IG formalar).
- Maydonlarni ajratish: `name|Name|ism` → ism; `phone|Phone|telefon` → telefon; `tranid` yoki `leadgen_id` yoki `id` → `external_id`; qolgan hammasi `form_answers`; `utm_*` → `utm`.
- Tilda ulanishni tekshirish uchun yuboradigan sinov so'roviga (`test=test` kabi, telefonsiz) 200 qaytariladi, lid yaratilmaydi.
- Javob 2 soniyadan tez; xatoda 5xx (manba qayta yuboradi, idempotentlik takror yozishni to'xtatadi).
- So'rovlar soni cheklanadi (bitta manbadan daqiqasiga 120 ta); oshsa 429. Serverless'da xotiradagi hisoblagich ishlamaydi — hisob bazada (oxirgi daqiqadagi `lead_applications`). Vercel Firewall ishlatilmaydi: prod Airnet serverida (D-34).
- Route `SUPABASE_SECRET_KEY` bilan faqat `ingest_application()`ni chaqiradi; bu funksiyani bajarish huquqi faqat `service_role`da (`authenticated` va `anon`dan olib tashlangan).
- Ariza qabul qilingandan ekranda ko'ringuncha ≤ 10 soniya (`AC-11`).

### 8.2 FB / IG formalar
- MVP: Zapier yoki Make sahifasi formani o'qiydi va 8.1 manziliga JSON yuboradi. To'g'ridan-to'g'ri Meta API — keyingi bosqich.

### 8.3 Telefoniya (MicroSIP)
- Raqam `callto:+998XXXXXXXXX` havolasi; MicroSIP o'zi teradi.
- Tugma bosilganda `log_call_attempt(lead_id)` — `attempts_count + 1`, `first_attempt_at`, `call_attempt` hodisasi.
- Qo'ng'iroq natijasini operator etap orqali belgilaydi. Yozuv, avtomatik jurnal, xulosa — keyingi bosqich (7.4 dagi bo'sh joy).

### 8.4 Zaxira yo'l (pilot)
- Yangi tizim ishlamay qolsa, pilot manbalarining webhook manzili qo'lda eski ERP'ga qaytariladi. Qadamlar `docs/runbook.md`da (S16 da yoziladi).

## 9. Xavfsizlik va maxfiylik

1. **RLS hamma jadvalda.** Har bir rol uchun ruxsat policy bilan yoziladi va pgTAP testi bilan isbotlanadi (`AC-90`).
2. **anon roli hech narsaga kira olmaydi.** Hech bir funksiya `anon`ga ochilmaydi; har yangi funksiyadan keyin `revoke execute ... from public, anon`. (Oldingi `crm-system` loyihasida `SECURITY DEFINER` funksiyasi `anon`ga ochiq qolib, butun baza o'qilishi mumkin bo'lgan — takrorlanmasin.)
3. **`SECURITY DEFINER`** faqat zarur bo'lsa; ichida `auth.uid()` va rolni tekshiradi; `set search_path = ''`.
4. **Kalitlar:** `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` brauzerda; `SUPABASE_SECRET_KEY` faqat serverda (webhook va admin amallari), hech qachon `NEXT_PUBLIC_` bilan emas. Kalitlar faqat hosting sozlamalarida (sinov: Vercel/Supabase; prod: Airnet serveridagi muhit o'zgaruvchilari), repoda emas.
5. **Ochiq ro'yxatdan o'tish o'chirilgan.** Xodimni faqat admin yaratadi; vaqtinchalik parol bir marta ko'rsatiladi; birinchi kirishda almashtiriladi.
6. **Telefon yashirish va sog'liq javoblari** — bazada majburlanadi, ekranda emas:
   - `customers.phone_e164` ustuni `authenticated`dan yopiq; hamma joy `phone_masked`ni o'qiydi.
   - To'liq raqam (qo'ng'iroq tugmasi uchun) — `get_full_phone(lead_id)` (`security definer`, 3-bo'limdagi huquqni tekshiradi).
   - Formadagi javoblar `lead_private` jadvalida, alohida RLS bilan; eksportga va log'larga tushmaydi.
   - pgTAP testi: boshqa operator na to'liq raqamni, na `lead_private`ni o'qiy oladi; direktor to'liq raqamni oladi (D-31), lekin `lead_private`ni o'qiy olmaydi.
7. **Eksport** faqat admin, `audit_log`ga yoziladi; telefon to'liq faqat admin eksportida.
8. **Admin uchun 2 bosqichli kirish** (Supabase Auth MFA, TOTP) — `/sozlamalar` va eksport AAL2 talab qiladi.
9. **Audit:** etap, biriktirish, o'tkazish, rol, narx, eksport — hammasi yoziladi; `lead_events` va `audit_log` jadvallarida `update`/`delete` taqiqlangan.
10. **Zaxira nusxa:** prod (Airnet) bazasining kunlik zaxirasi (`pg_dump` + WAL arxivi), asosiy serverdan tashqarida, lekin O'zbekistonda saqlanadi; tiklash oyiga 1 marta sinaladi (`docs/runbook.md`).
11. **Server joylashuvi:** haqiqiy mijoz ma'lumoti faqat O'zbekistonda, Airnet serverida (D-34). Supabase Cloud va Vercel — faqat sinov, faqat soxta ma'lumot. Rozilik matni — kompaniya yuristi (`Q-11`).
12. **Repo gigiyenasi:** `.env*` (`.env.example`dan tashqari), ma'lumotlar bazasi fayllari va haqiqiy mijoz ma'lumoti repoga tushmaydi; seed faqat soxta ma'lumot.

## 10. Nofunksional talablar

| Talab | Qiymat |
|---|---|
| Yuklama | Kuniga 5000 ta ariza va 100 000 ta lidli bazada ro'yxatlar sekinlashmaydi (`AC-95`) |
| Sahifa tezligi | Navbat va lid kartochkasi p95 < 1,5 s (ish kompyuteri, oddiy internet) |
| Webhook → ekran | ≤ 10 s |
| Til | Faqat o'zbek (lotin); sanalar "29-noyabr, 17:20", "bugun 14:30" |
| Pul | "760 000 so'm" (bo'shliq bilan, tiyinsiz) |
| Vaqt zonasi | Asia/Tashkent hamma joyda |
| Mavzu | Yorug' va qorong'i, har xodim o'zi tanlaydi |
| Qurilma | Faqat kompyuter (Chrome, 1280px+); telefonga moslash talab qilinmaydi (D-30) |
| Kirish imkoniyati | Klaviatura bilan ishlash, ko'rinadigan fokus, kontrast 4.5:1 |
| Xatolar | Sentry (sinov va prod, `Q-13`): faqat texnik ma'lumot. Xato xabarlariga shaxsiy ma'lumot (telefon, ism, sog'liq) tushmaydi. Foydalanuvchiga tushunarli o'zbekcha xabar |
| Ko'chirilish | Ilova self-hosted Supabase (Docker) va oddiy Node.js serverda (Next.js `output: 'standalone'`, Docker) to'liq ishlaydi. Faqat Vercel yoki Supabase Cloud'da bor xususiyatlar ishlatilmaydi (Vercel Cron, Edge Config, Vercel Firewall, Vercel KV/Blob, Supabase Edge Functions va h.k.). Rejalashtirilgan ishlar — bazadagi `pg_cron` (D-34) |
| "Jami" raqamlar | Har doim butun filtr bo'yicha, sahifa bo'yicha emas |

## 11. Metrikalar (kunlik hisobot)

| # | Nomi | Hisoblash |
|---|---|---|
| M1 | Lidgacha tezlik | `first_attempt_at − created_at`: o'rtacha va eng sekin 10% (p90), daqiqada |
| M2 | Yo'qolgan lidlar | Yaratilganiga 24 soatdan oshgan, `attempts_count = 0` bo'lgan lidlar soni |
| M3 | Bog'lanish darajasi | Gaplashilgan / jami lid. "Gaplashilgan" — etapi `callback`, `ordered` yoki `lost/refused` bo'lgan |
| M4 | Buyurtma summasi | Tasdiqlangan (`order_review = 'confirmed'`) buyurtmalar `order_total` yig'indisi va soni; alohida — tasdiq kutayotganlar (D-28) |
| M5 | Vykup | MVP'da "—" (ma'lumot eski ERP'da) |
| M6 | Eski mijoz ulushi | `returning_customer` arizalar / jami arizalar |
| M7 | Operator samaradorligi | Soatiga qo'ng'iroq urinishlari va tasdiqlangan buyurtma summasi (`work_sessions` bo'yicha ish soati) |

Har bir metrika bitta SQL `view`da hisoblanadi va hamma ekran o'shandan oladi (eski tizimdagi "ikki ekranda ikki xil raqam" muammosi takrorlanmasin). Har formulaga test yoziladi.

## 12. Qabul mezonlari (AC)

Format: **Berilgan / Qachon / Unda.** Har AC kamida bitta avtomatik test bilan yopiladi (pgTAP, Vitest yoki Playwright).

### Kirish va rollar
- **AC-01** Admin yangi xodim yaratadi → vaqtinchalik parol bir marta ko'rsatiladi; xodim kirganda `/parol`ga yo'naltiriladi va parolni almashtirmaguncha boshqa sahifa ochilmaydi.
- **AC-02** Ro'yxatdan o'tish sahifasi yo'q; `signUp` chaqiruvi rad etiladi.
- **AC-03** Operator boshqa operatorning lidini URL orqali ochsa → "Topilmadi" (bazadan ham qaytmaydi).
- **AC-04** Ish boshqaruvchi boshqa xonaning lidini ko'ra olmaydi.
- **AC-05** Direktor hamma xonani ko'radi, lekin hech narsani o'zgartira olmaydi.

### Lid qabul qilish
- **AC-10** Tilda formasi to'g'ri token bilan yuborildi → lid manba bog'langan xonaning taqsimlanmagan ro'yxatiga tushadi.
- **AC-11** Ariza yuborilgandan ≤ 10 s ichida ish boshqaruvchi ekranida (yangilamasdan) paydo bo'ladi.
- **AC-12** Noto'g'ri token → 401, baza o'zgarmaydi.
- **AC-13** Bir xil `tranid` ikki marta → bitta ariza, bitta lid.
- **AC-14** Manbasi xonaga bog'lanmagan ariza → lid "Xonasiz lidlar"da; admin uni xonaga yuboradi.
- **AC-15** Bazada bor telefondan yangi ariza → yangi lid taqsimlanmaganlar ro'yxatiga "Eski mijoz" belgisi bilan tushadi (oldingi lidlar soni, oxirgisi qachon, kimda, natijasi); avtomatik qo'shish yoki qayta ochish yo'q.
- **AC-16** Ish boshqaruvchi eski mijoz lidini operatorga biriktiradi → operator kartochkada "Oldingi murojaatlar"ni ko'radi; ish boshqaruvchi uni "Dublikat" deb yopsa, lid `duplicate_of` bilan oldingisiga bog'lanadi.
- **AC-17** Qo'lda yangi lid: telefon kiritilganda shu mijozning oldingi lidi bo'lsa, "Bu mijoz Dilnozada, 2 kun oldin" ogohlantirishi va o'sha lidga havola chiqadi.
- **AC-18** Tilda sinov so'rovi (telefonsiz) → 200, lid yaratilmaydi.

### Taqsimlash va rahbar paneli
- **AC-20** Ish boshqaruvchi 5 ta lidni belgilab bitta operatorga biriktiradi → 1 ta partiya (5 lid, o'sha paytdagi 1 lid xarajati), operatorga "5 ta yangi lid" bildirishnomasi.
- **AC-21** "Kun yopildi" holatidagi operator tanlov ro'yxatida chiqmaydi va baza ham biriktirishni rad etadi.
- **AC-22** Biriktirilgan lid hech qachon avtomatik boshqa operatorga o'tmaydi.
- **AC-23** O'tkazishda sabab bo'sh bo'lsa — rad etiladi; to'g'ri o'tkazish tarixda "kim, kimdan, kimga, nima uchun" bilan ko'rinadi.
- **AC-24** Operator kartochkasidagi "oxirgi partiya" raqamlari (soni, ochiq, buyurtma %, summa, xarajat) `batch_stats` bilan bir xil.
- **AC-25** 1 lid xarajati o'zgartirilsa, faqat keyingi partiyalarga ta'sir qiladi.

### Buyurtmani tasdiqlash
- **AC-26** Operator lidni "Buyurtma chiqarildi"ga o'tkazadi → `order_review = pending`, ish boshqaruvchiga bildirishnoma, lid uning "Tasdiq kutayotgan buyurtmalar" ro'yxatida.
- **AC-27** "Qaytarish" sabab yoki vaqtsiz rad etiladi; to'g'ri qaytarilsa lid o'sha operatorda "Qayta qo'ng'iroq" etapiga o'tadi, shu vaqtga vazifa qo'yiladi, operatorga bildirishnoma, tarixda sabab.
- **AC-28** "Tasdiqlash"dan keyin operator ham, ish boshqaruvchi ham lidning etapi, savati va maydonlarini o'zgartira olmaydi (baza rad etadi); admin o'zgartira oladi.
- **AC-29** Operator va xona summasi faqat tasdiqlangan buyurtmalardan hisoblanadi; tasdiq kutayotganlar alohida ko'rsatiladi.

### Operator ish joyi va lid kartochkasi
- **AC-30** Navbatda vaqti kelgan qayta qo'ng'iroq eng tepada turadi.
- **AC-31** Ro'yxat, kanban va bildirishnomalarda telefon `+998 90 *** 45 67` ko'rinishida.
- **AC-32** "Qo'ng'iroq qilish" bosilganda `attempts_count` 1 ga oshadi va tarixda "Qo'ng'iroq urinishi" paydo bo'ladi.
- **AC-33** "Qayta qo'ng'iroq" kun va soat tanlanmasdan o'tmaydi; tanlansa, shu vaqtga bitta ochiq vazifa bo'ladi (eski callback bekor qilinadi).
- **AC-34** "Buyurtma chiqarildi": tekshiruv to'liq bo'lsa darhol o'tadi; ko'cha/uy yoki ORD yo'q bo'lsa, oyna yetishmagan maydonlarni ko'rsatadi va to'ldirilgach o'tadi; `order_total` savat summasiga teng.
- **AC-35** "Yo'qotildi → Rad etdi" sababsiz o'tmaydi; "Boshqa" sababi matnsiz o'tmaydi.
- **AC-36** Lid yopilganda (buyurtma yoki yo'qotildi) uning barcha ochiq vazifalari yopiladi.
- **AC-37** Spam/Bog'lanib bo'lmadi — kamida bitta qo'ng'iroq urinishi bo'lmasa rad etiladi.
- **AC-38** Yo'qotilgan lidda "Qayta ochish" → etap Ko'tarmadi, 15 daqiqaga urinish vazifasi. Buyurtma chiqarilgan lidda "Qayta ochish" yo'q.
- **AC-39** Ochiq, biriktirilgan, etapi "Yangi" bo'lmagan va vazifasi yo'q lid qizil bo'ladi va rahbarning "Diqqat" ro'yxatiga tushadi.
- **AC-40** Ko'tarmadi jadvali: urinishlar ketma-ketligi 15 daq → 1 soat → 3 soat → ertasi 10:00; operator smenasidan tashqari vaqt uning keyingi smenasi boshiga suriladi; 5 kundan keyin lid avtomatik "Bog'lanib bo'lmadi".
- **AC-41** Savatga 2 ta Qora Sedana (Lid narxi) va 1 ta Omega (Baza narxi) qo'shilsa, jami = 2 × Qora Sedana lid narxi + 1 × Omega baza narxi; narx turi tanlanmasa qator saqlanmaydi; mahsulot narxi keyin o'zgarsa ham shu lidning qatori o'zgarmaydi.
- **AC-42** `‹ ›` tugmalari joriy filtr va tartib bo'yicha oldingi/keyingi lidni ochadi.
- **AC-43** Ikki xodim bitta kartochkani ochsa, ikkinchisida "hozir ... ishlayapti" yozuvi chiqadi va o'zgartirish tugmalari o'chiq; eski `version` bilan saqlashga urinish rad etiladi.
- **AC-44** Kanbanda kartochkani "Qayta qo'ng'iroq" ustuniga sudrash kun va soat oynasini ochadi; oyna bekor qilinsa etap o'zgarmaydi va kartochka joyiga qaytadi.
- **AC-47** Operator qo'lda narx yozadi: `min_price`dan past bo'lsa rad etiladi; teng yoki yuqori bo'lsa saqlanadi va tarixda "narx: X → Y" yozuvi paydo bo'ladi.
- **AC-48** 2-smena operatorida Ko'tarmadi jadvali "ertasi 10:00" bersa, vazifa ertasi 15:00 ga qo'yiladi; 1-smena operatorida 18:00 dan keyinga tushgan vaqt ertasi 09:00 ga suriladi.

### Qayta qo'ng'iroq nazorati
- **AC-45** Qayta qo'ng'iroq vaqti kelganda operatorga bitta `task_due` bildirishnomasi keladi.
- **AC-46** 3 kun kechiksa, ish boshqaruvchiga bitta `callback_overdue` keladi va lid "Diqqat"da turadi.

### Chat va bildirishnomalar
- **AC-50** `@Kamola` yozilgan xabar → Kamolaga bildirishnoma; qo'ng'iroqcha soni 1 ga oshadi (sahifani yangilamasdan).
- **AC-51** Lid chatiga ish boshqaruvchi belgilamasdan yozsa ham mas'ul operatorga bildirishnoma boradi.
- **AC-52** Bildirishnoma bosilganda tegishli lid ochiladi va bildirishnoma o'qilgan bo'ladi.
- **AC-53** Xodim faqat o'zi ko'ra oladigan lidlarning xabarlarini o'qiydi (RLS).

### Barcha lidlar, sozlamalar, hisobot
- **AC-60** `/lidlar` da "Jami" butun filtr bo'yicha (sahifa bo'yicha emas).
- **AC-61** Admin manba yaratadi → webhook URL va token bir marta ko'rsatiladi; manba bitta xonaga bog'lanadi.
- **AC-62** Admin mahsulot narxini o'zgartiradi → `audit_log`da yozuv.
- **AC-63** Eksport faqat admin, MFA bilan; `audit_log`da kim va qachon.
- **AC-70** Kunlik hisobot M1–M7 ni ko'rsatadi; har biri `daily_metrics` bilan bir xil; M5 "—".

### Pilot
- **AC-81** Pilot xona manbalari faqat yangi tizimga ulangan; qolgan xonalar eski ERP'da ishlaydi.
- **AC-90** Har bir jadval uchun RLS testi: 4 rol × o'qish/yozish ruxsatlari.
- **AC-95** Yuklama sinovi: 5000 ariza / sutka tezligida 1 soat va 100 000 lidli bazada navbat p95 < 1,5 s.

### Operator oynasi: qidiruv, saqlangan filtr, kanban summasi, teglar (S18, D-37)
- **AC-100** Operator Ro'yxat yoki Kanbanda ism (qismi) yoki to'liq telefon raqamini yozsa, faqat o'z lidlaridan mos kelganlari qoladi; "Jami" va ustun sonlari shu filtr bo'yicha.
- **AC-101** Operator joriy filtrni nom bilan saqlaydi, keyin bir bosishda qo'llaydi va o'chiradi; 11-filtr rad etiladi; boshqa xodim uning saqlangan filtrlarini ko'rmaydi (RLS).
- **AC-102** Ro'yxat yoki Kanbandan (filtr bilan) ochilgan kartochkada `‹ N / M ›` shu filtr va tartib bo'yicha; Navbatdan ochilsa — navbat tartibida (AC-42 ni to'ldiradi).
- **AC-103** Kanban ustuni sarlavhasida soni va summasi; summa ochiq etaplarda savat summalari yig'indisi, "Buyurtma chiqarildi"da buyurtma summalari yig'indisi; to'g'ridan-to'g'ri SQL hisobiga teng.
- **AC-104** Etap o'zgarganda `stage_changed_at` yangilanadi; kanban kartochkasida etapda turgan vaqt ko'rinadi.
- **AC-105** Admin teg yaratadi; operator o'z lidiga teg qo'yadi va olib tashlaydi — tarixda yozuv paydo bo'ladi; operator teg yarata olmaydi va boshqa operator lidiga teg qo'ya olmaydi; teg bo'yicha filtr ishlaydi.

### SalesGo tajribasidan (S19–S22, D-38)

**S19 — Tezkor analitika va qulayliklar**
- **AC-110** Hisobotdagi "Bog'lanish tezligi": tanlangan davrda kelgan lidlar uchun kelgandan birinchi qo'ng'iroq urinishigacha **ish vaqtidagi** daqiqalar (ish vaqti — smenalar birlashmasi, `app_settings.shifts`, Asia/Tashkent; tunda kelgan lidning soati ish boshlanganda yuradi): mediana, o'rtacha, "15 daqiqa ichida" ulushi, hali bog'lanilmaganlar soni; operatorlar kesimida ham. Har raqam to'g'ridan-to'g'ri SQL hisobiga teng.
- **AC-111** "Voronka samaradorligi": davrda kelgan lidlar uchun har etapga yetganlar soni, keyingi etapga o'tish foizi, etapda o'rtacha turgan vaqt (`lead_events` dan), har etapdan yo'qotilganlar soni va "eng ko'p lid «X» etapidan keyin yo'qolyapti" degan bitta jumla.
- **AC-112** "Lidlar nega yo'qolyapti": 7 kun / 30 kun / shu oy bo'yicha yo'qotilgan lidlar soni va foizi — rad etish sabablari bo'yicha va turlari (Bog'lanib bo'lmadi, Spam, Dublikat) bo'yicha; foizlar yig'indisi 100.
- **AC-113** Tayyor filtrlar (operator Ro'yxat/Kanban va `/lidlar`): "Vazifasiz", "Vazifasi kechikkan", "Bugun", "Kecha", "7 kun", "30 kun" — bir bosishda; "Jami" shu filtr bo'yicha.
- **AC-114** Lid kartochkasi tarixida filtr (Hammasi / Chat / Qo'ng'iroqlar / Tizim) va matn bo'yicha qidiruv.
- **AC-115** Doimiy izoh: lidni o'zgartira oladigan xodim kartochka tepasiga bitta doimiy izoh yozadi yoki o'zgartiradi; har o'zgarish tarixga (`pinned_note_changed`).
- **AC-116** Bildirishnomalar panelida bir xil turdagi bildirishnomalar (masalan, "Vazifa vaqti keldi") bitta qatorga guruhlanadi: "N ta …", bosilsa ichidagilar ochiladi.

**S20 — Lidlarni fayldan import qilish**
- **AC-120** Admin (barcha xonalar) yoki ish boshqaruvchi (faqat o'z xonasi) CSV yoki XLSX yuklaydi. Ustunlar: Ism*, Telefon*, Mahsulot, Viloyat, Izoh; Facebook reklama formasidan yuklangan CSV o'zgartirmasdan taniladi (ism, telefon, forma javoblari). Yuklashdan oldin "Ko'rib chiqish": nechta yangi mijoz, nechta eski mijoz, nechta avval yuklangan, nechta xato qator.
- **AC-121** Tasdiqlangach har qator webhook (`ingest_application`) qoidalari bilan yoziladi: telefon normallashadi, har qator yangi lid, telefoni bazada bor bo'lsa "Eski mijoz" belgisi (6.2, D-27 — tizim avtomatik birlashtirmaydi), forma javoblari `lead_private`ga. Bir faylda 5000 qatorgacha. Har import `imports` jadvaliga va `audit_log`ga yoziladi; xuddi shu qator (FB lead ID yoki telefon + ism) ikkinchi marta yuklansa, lid yaratilmaydi ("avval yuklangan").
- **AC-122** Xato qatorlar (telefon noto'g'ri, ism yo'q) o'tkazib yuboriladi va hisobotda qator raqami va sababi bilan ko'rsatiladi.

**S21 — Reja, reyting, davomat**
- **AC-130** Admin har operatorga oylik reja qo'yadi: tasdiqlangan buyurtmalar soni va summasi (so'm); o'zgarish `audit_log`ga.
- **AC-131** Operator bosh sahifasida "Mening rejam": shu oy tasdiqlangan buyurtmalar / reja (soni va summasi), progress, qolgan ish kunlari, "Bugun yana N ta kerak" (qolgan reja ÷ qolgan ish kunlari, yuqoriga yaxlitlab), fakt reja × o'tgan kunlar ulushidan past bo'lsa "Sur'at past" ogohlantirishi.
- **AC-132** Reyting: xonadagi operatorlar shu oy tasdiqlangan buyurtma summasi bo'yicha (teng bo'lsa soni bo'yicha); operator o'z o'rnini va hamkasblarining ismi, soni va summasini ko'radi.
- **AC-133** Davomat: kun ichida birinchi "Ishdaman" bosilganda kelish vaqti yoziladi; smena boshidan 10 daqiqadan kech bo'lsa "kechikdi N daq". Rahbar panelida bugungi kelish va kechikishlar; hisobotda oy bo'yicha kechikishlar soni.

**S22 — Skript, qaytarish, yo'qotilganlar hovuzi**
- **AC-140** Admin qo'ng'iroq skriptini yozadi (bosqichlar: tartib, sarlavha, matn). Operator lid kartochkasida "Skript" panelini ochib, bosqichlarni o'qiydi.
- **AC-141** Etapni o'zgartirgan xodim 30 soniya ichida "Qaytarish"ni bossa, lid oldingi etapga qaytadi, shu o'zgarish bilan bekor qilingan vazifalar tiklanadi, tarixga "Qaytarildi" yoziladi. 30 soniyadan keyin, lidda keyin boshqa o'zgarish bo'lsa yoki "Buyurtma chiqarildi"ga o'tish bo'lsa — rad etiladi.
- **AC-142** Yo'qotilganlar hovuzi: ish boshqaruvchi (admin — hamma xonalar) yo'qotilgan lidlarni sana va sabab bo'yicha ko'radi, filtrlaydi, tanlanganlarini operatorga qayta ishlash uchun biriktiradi: lid AC-38 qoidasi bilan "Ko'tarmadi"ga qayta ochiladi. Operator hovuzni ko'rmaydi.

### Operator oynasi v2 — ishlashga tayyor (S23, D-39)
- **AC-150** Operator kirgach "Bosh sahifa"ga tushadi. Eng katta blok — "Keyingi lid": ism, yashirin telefon, mahsulot, sabab ("Qayta qo'ng'iroq vaqti keldi · 15:00" yoki "Yangi · 12 daqiqa kutyapti"), "Qo'ng'iroq qilish" (urinish yoziladi, AC-32) va "Kartochkani ochish". Yonida davomat ("Keldim"), "Mening rejam", reyting; pastda bugungi vazifalar (kechikkan + bugun) va bugungi ko'rsatkichlar. Har raqam view'dan.
- **AC-151** Chap menyu yozuvli va guruhlangan ("Ish": Bosh sahifa, Mijozlarim, Vazifalar; "Yangi lid" tugmasi); yig'ib faqat ikonka holatiga o'tkaziladi va tanlov eslab qolinadi. Pastda foydalanuvchi bloki: ism, rol, xona; menyusida "Parolni o'zgartirish", "Tungi / Yorug' mavzu", "Chiqish".
- **AC-152** Tepada qidiruv (Ctrl+K): ism, to'liq telefon yoki raqamning oxirgi 4 xonasi bo'yicha; operator faqat o'z lidlarini topadi (RLS); natijalar klaviatura bilan tanlanadi, Enter lidni ochadi.
- **AC-153** "Vazifalarim": Kechikkan / Bugun / Ertaga / Shu hafta / Keyinroq bo'limlari; har vazifada "Bajarildi" va "Ko'chirish" (kun va soat, smena ichida); "Hafta" ko'rinishi — kunlar ustunlarida vazifalar.
- **AC-154** Operator ekranlarida sana tanlash o'zbekcha: kk.oo.yyyy ko'rinishi, oy va hafta kunlari nomlari o'zbekcha; brauzerning inglizcha sana maydoni ishlatilmaydi.
- **AC-155** "Tungi" (qorong'i) mavzu standart, "Yorug'" mavzu tanlanadi. Matn va fon kontrasti ≥ 4.5:1; etap ranglari ikkala mavzuda o'qiladi; pul summalari bitta (oltin) rangda.

## 13. MVP'ga kirmaydi

Logistika va logistika roli, kuryer va BTS integratsiyasi, vykup hisobi, oylik va bonus, mijozga SMS/Telegram, qo'ng'iroq yozuvi va AI tahlil/xulosa (faqat bo'sh joy), AI yordamchi (Gemini), ombor, reklama analitikasi, qayta sotuv voronkasi, Meta API bilan to'g'ridan-to'g'ri integratsiya, mobil ilova, Ehson va Umra.

## 14. Keyingi bosqichlarga tayyorgarlik (hozir qurilmaydi, lekin yo'l yopilmasin)

Yangi tizim kelajakda eski ERP'ni to'liq almashtiradi (D-33): buyurtmani boshqarish, logistika va kuryer, BTS, vykup, ombor, oylik va bonus, qayta sotuv, telefoniya, AI yordamchi. Shuning uchun hozirdan:
- Har yangi modul o'z jadvallari, funksiyalari va RLS policy'lari bilan alohida domen bo'lib qo'shiladi (`src/features/<domain>/`, migratsiyalar domen nomi bilan). MVP jadvallari keyingi modullar uchun qayta yozilmaydi, faqat kengaytiriladi.
- `app_role` enum'iga keyin rollar qo'shiladi (masalan, `logistics`, `accountant`, `warehouse`); RLS yordamchi funksiyalari (`current_app_role()`, `can_see_lead()`) yangi rol qo'shish oson bo'ladigan qilib yoziladi.
- Mijoz (`customers`) — markaziy yozuv: kelajakdagi buyurtmalar, yetkazishlar, qayta sotuv shunga bog'lanadi.
- Pul, sana, telefon formatlari va `lead_events`/`audit_log` yozish tartibi hamma modulda bir xil.

- `leads`dagi qo'ng'iroq xulosasi bloki va `days_per_unit` ustuni kelajak uchun.
- AI yordamchi uchun: barcha o'qish so'rovlari RLS bilan ishlaydigan, oldindan yozilgan funksiyalar sifatida quriladi — keyin Gemini aynan shularni chaqiradi.
- Buyurtma moduli tasdiqlangan (`order_review = 'confirmed'`) lidlardan boshlanadi, ularni logistika roli o'zgartiradi; `ord_number` keyinchalik ichki buyurtmaga almashtiriladi.
