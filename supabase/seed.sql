-- Demo / test data. FAKE ONLY: no real customers, staff or prices (CLAUDE.md).
-- Passwords are added by the app seeder (bcrypt runs in Node): see src/lib/db/seed-demo.ts.

-- Regions and districts of Uzbekistan (Q-07: prepared by Claude, to be reviewed by Muzaffar).
with r(name, sort, districts) as (values
  ('Toshkent shahri', 1, array['Bektemir','Chilonzor','Mirobod','Mirzo Ulug''bek','Olmazor','Sergeli','Shayxontohur','Uchtepa','Yakkasaroy','Yangihayot','Yashnobod','Yunusobod']),
  ('Toshkent viloyati', 2, array['Angren','Bekobod','Bo''ka','Bo''stonliq','Chinoz','Ohangaron','Oqqo''rg''on','Olmaliq','Parkent','Piskent','Qibray','Quyichirchiq','Yangiyo''l','Yuqorichirchiq','Zangiota','O''rtachirchiq','Chirchiq','Nurafshon']),
  ('Andijon', 3, array['Andijon shahri','Andijon tumani','Asaka','Baliqchi','Bo''ston','Buloqboshi','Izboskan','Jalaquduq','Marhamat','Oltinko''l','Paxtaobod','Qo''rg''ontepa','Shahrixon','Ulug''nor','Xo''jaobod','Xonobod']),
  ('Buxoro', 4, array['Buxoro shahri','Buxoro tumani','G''ijduvon','Jondor','Kogon','Olot','Peshku','Qorako''l','Qorovulbozor','Romitan','Shofirkon','Vobkent']),
  ('Farg''ona', 5, array['Farg''ona shahri','Farg''ona tumani','Beshariq','Bog''dod','Buvayda','Dang''ara','Furqat','Qo''qon','Qo''shtepa','Quva','Quvasoy','Marg''ilon','Oltiariq','Rishton','So''x','Toshloq','Uchko''prik','O''zbekiston','Yozyovon']),
  ('Jizzax', 6, array['Jizzax shahri','Arnasoy','Baxmal','Do''stlik','Forish','G''allaorol','Mirzacho''l','Paxtakor','Sharof Rashidov','Yangiobod','Zafarobod','Zarbdor','Zomin']),
  ('Xorazm', 7, array['Urganch shahri','Urganch tumani','Bog''ot','Gurlan','Hazorasp','Xiva','Xonqa','Qo''shko''pir','Shovot','Tuproqqal''a','Yangiariq','Yangibozor']),
  ('Namangan', 8, array['Namangan shahri','Namangan tumani','Chortoq','Chust','Kosonsoy','Mingbuloq','Norin','Pop','To''raqo''rg''on','Uchqo''rg''on','Uychi','Yangiqo''rg''on','Davlatobod']),
  ('Navoiy', 9, array['Navoiy shahri','Zarafshon','Karmana','Konimex','Navbahor','Nurota','Qiziltepa','Tomdi','Uchquduq','Xatirchi']),
  ('Qashqadaryo', 10, array['Qarshi shahri','Qarshi tumani','Chiroqchi','Dehqonobod','G''uzor','Kasbi','Kitob','Koson','Ko''kdala','Mirishkor','Muborak','Nishon','Qamashi','Shahrisabz','Yakkabog''']),
  ('Samarqand', 11, array['Samarqand shahri','Samarqand tumani','Bulung''ur','Ishtixon','Jomboy','Kattaqo''rg''on','Narpay','Nurobod','Oqdaryo','Paxtachi','Payariq','Pastdarg''om','Qo''shrabot','Toyloq','Urgut']),
  ('Sirdaryo', 12, array['Guliston shahri','Guliston tumani','Boyovut','Mirzaobod','Oqoltin','Sardoba','Sayxunobod','Sirdaryo tumani','Xovos','Yangiyer','Shirin']),
  ('Surxondaryo', 13, array['Termiz shahri','Termiz tumani','Angor','Bandixon','Boysun','Denov','Jarqo''rg''on','Muzrabot','Oltinsoy','Qiziriq','Qumqo''rg''on','Sariosiyo','Sherobod','Sho''rchi','Uzun']),
  ('Qoraqalpog''iston Respublikasi', 14, array['Nukus shahri','Nukus tumani','Amudaryo','Beruniy','Bo''zatov','Chimboy','Ellikqal''a','Kegeyli','Mo''ynoq','Qanliko''l','Qo''ng''irot','Qorao''zak','Shumanay','Taxiatosh','Taxtako''pir','To''rtko''l','Xo''jayli'])
), ins as (
  insert into public.regions (name, sort) select name, sort from r returning id, name
)
insert into public.districts (region_id, name)
select ins.id, unnest(r.districts) from ins join r on r.name = ins.name;

insert into public.refuse_reasons (name, requires_note, sort) values
  ('Qimmat', false, 1),
  ('Hozir pul yo''q', false, 2),
  ('Kerak emas, qiziqmaydi', false, 3),
  ('Natijasiga ishonmaydi', false, 4),
  ('Shifokor bilan maslahatlashadi', false, 5),
  ('Oilasi bilan maslahatlashadi', false, 6),
  ('Boshqa mahsulot ichyapti yoki allaqachon olgan', false, 7),
  ('Sog''lig''i sabab icha olmaydi (homiladorlik, dori, allergiya)', false, 8),
  ('Yetkazish shartlari to''g''ri kelmadi', false, 9),
  ('Boshqa', true, 10);

-- Sample prices per 1 unit (A16: real prices are entered by the admin before the pilot).
-- D-24 example: 4 units list 1 600 000, lead 1 200 000, standard 1 000 000, base 950 000.
insert into public.products (name, color, list_price, price_lead, price_standard, price_base, min_price, sort) values
  ('AJR Qora Sedana', '#6D4AFF', 400000, 300000, 250000, 237500, 225000, 1),
  ('AJR MEN', '#0369A1', 420000, 320000, 270000, 255000, 240000, 2),
  ('AJR Women', '#BE185D', 420000, 320000, 270000, 255000, 240000, 3),
  ('AJR Kids', '#B45309', 300000, 230000, 190000, 180000, 170000, 4),
  ('Estet', '#BE123C', 380000, 290000, 240000, 228000, 215000, 5),
  ('Omega', '#15803D', 340000, 260000, 220000, 209000, 200000, 6);

insert into public.rooms (id, name, lead_cost, is_pilot) values
  ('00000000-0000-4000-8000-000000000201', '2-xona', 25000, true),
  ('00000000-0000-4000-8000-000000000301', '3-xona', 27000, false);

insert into public.profiles (id, full_name, phone_e164, role, room_id, shift, work_status, must_change_password) values
  ('00000000-0000-4000-8000-000000000001', 'Admin Adminov', '+998900000001', 'admin', null, null, 'day_closed', false),
  ('00000000-0000-4000-8000-000000000002', 'Rustam Direktorov', '+998900000002', 'director', null, null, 'day_closed', false),
  ('00000000-0000-4000-8000-000000000003', 'Bobur Aliyev', '+998900000003', 'manager', '00000000-0000-4000-8000-000000000201', null, 'working', false),
  ('00000000-0000-4000-8000-000000000004', 'Sardor Toshev', '+998900000004', 'manager', '00000000-0000-4000-8000-000000000301', null, 'working', false),
  ('00000000-0000-4000-8000-000000000011', 'Dilnoza Karimova', '+998901111111', 'operator', '00000000-0000-4000-8000-000000000201', 'morning', 'working', false),
  ('00000000-0000-4000-8000-000000000012', 'Kamola Nazarova', '+998902222222', 'operator', '00000000-0000-4000-8000-000000000201', 'evening', 'working', false),
  ('00000000-0000-4000-8000-000000000013', 'Jasur Ergashev', '+998903333333', 'operator', '00000000-0000-4000-8000-000000000201', 'morning', 'day_closed', false),
  ('00000000-0000-4000-8000-000000000021', 'Aziz Rahimov', '+998904444444', 'operator', '00000000-0000-4000-8000-000000000301', 'morning', 'working', false),
  ('00000000-0000-4000-8000-000000000022', 'Malika Yusupova', '+998905555555', 'operator', '00000000-0000-4000-8000-000000000301', 'evening', 'working', false);

update public.rooms set manager_id = '00000000-0000-4000-8000-000000000003' where id = '00000000-0000-4000-8000-000000000201';
update public.rooms set manager_id = '00000000-0000-4000-8000-000000000004' where id = '00000000-0000-4000-8000-000000000301';

-- Demo webhook sources. Token for all demo sources: demo-token (sha256 below).
insert into public.sources (id, name, kind, public_key, secret_hash, room_id) values
  ('00000000-0000-4000-8000-000000000501', 'Landing /toxir (Tilda)', 'tilda', 'demo-room2-tilda-key-000000001',
   '6c9b1f7d5c5d1e9b2d9a3d1d6c0d4f0f8ac13a5b2d2f3b5bb1b1e5a1c3d4e5f6', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000502', 'FB / IG forma (Make)', 'form_webhook', 'demo-room2-fbform-key-00000002',
   '6c9b1f7d5c5d1e9b2d9a3d1d6c0d4f0f8ac13a5b2d2f3b5bb1b1e5a1c3d4e5f6', '00000000-0000-4000-8000-000000000201'),
  ('00000000-0000-4000-8000-000000000503', 'Landing /sedana (Tilda)', 'tilda', 'demo-room3-tilda-key-000000003',
   '6c9b1f7d5c5d1e9b2d9a3d1d6c0d4f0f8ac13a5b2d2f3b5bb1b1e5a1c3d4e5f6', '00000000-0000-4000-8000-000000000301'),
  ('00000000-0000-4000-8000-000000000504', 'Eski landing (xonasiz)', 'tilda', 'demo-noroom-tilda-key-00000004',
   '6c9b1f7d5c5d1e9b2d9a3d1d6c0d4f0f8ac13a5b2d2f3b5bb1b1e5a1c3d4e5f6', null),
  ('00000000-0000-4000-8000-000000000505', 'Qo''lda kiritilgan', 'manual', 'internal-manual-source-key-0005', null, null),
  ('00000000-0000-4000-8000-000000000506', 'Kiruvchi qo''ng''iroq', 'incoming_call', 'internal-incoming-call-key-0006', null, null);
