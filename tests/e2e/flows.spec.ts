import { expect, test } from '@playwright/test';
import ExcelJS from 'exceljs';
import { login, PASSWORD } from './helpers';

test('login: wrong password is refused, then the dashboard opens', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/kirish/);
  await page.getByLabel('Login').fill('operator');
  await page.getByLabel('Parol').fill('notogri-parol');
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByText('Login yoki parol noto‘g‘ri')).toBeVisible();
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByRole('heading', { name: /Salom/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mening rejam' })).toBeVisible();
  await expect(page.getByText('sotish kerak')).toBeVisible();
  await expect(page.getByText('Mening oyligim')).toBeVisible();
  await expect(page.getByText('Bugungi eslatmalar').first()).toBeVisible();
  for (const item of ['Dashboard', 'Lidlar', 'Vazifalar', 'Analitika', 'AI agent']) {
    await expect(
      page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: item }),
    ).toBeVisible();
  }
});

test('new lead → card page: copy phone, Ko‘tarmadi, Zakaz', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Sinov Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 12 34');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Kids' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();

  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByRole('heading', { name: 'E2E Sinov Mijoz' })).toBeVisible();
  await expect(page.getByText('+998 97 555 12 34')).toBeVisible();
  await expect(page.getByText('Mas’ul operator')).toBeVisible();

  await page.getByRole('button', { name: 'Raqamni nusxalash' }).click();
  await expect(page.getByText(/Raqam nusxalandi/)).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /Ko‘tarmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await expect(page.getByText(/Yangi lead → Ko‘tarmadi/)).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await page.getByLabel(/Jami summa \(4 dona\)/).fill('950000');
  await page.getByLabel('Manzil').fill('Toshkent, Chilonzor');
  await page.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();
  await expect(page.getByText('950 000 so‘m').first()).toBeVisible();
  await expect(page.getByText('AJR Sedana Kids').first()).toBeVisible();
});

test('card: Most zakaz needs a date; notes can be pinned; questionnaire saves', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Most Zakaz');
  await dialog.getByLabel('Telefon').fill('97 555 98 76');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Most Zakaz' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /Most zakaz/ }).click();
  await page.getByLabel('Nima uchun keyinroq? (masalan: pensiyadan keyin)').fill('Pensiyadan keyin oladi');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Most zakaz');

  await page.getByLabel('Ichki izoh').fill('Muhim: faqat kechqurun qo‘ng‘iroq qiling');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).last().click();
  await expect(page.getByText('Muhim: faqat kechqurun qo‘ng‘iroq qiling')).toBeVisible();
  await page.getByRole('button', { name: 'Pin', exact: true }).click();
  await expect(page.getByLabel('Pinlangan')).toBeVisible();

  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const d = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await d.getByLabel('Yoshi').fill('46');
  await d.getByLabel('Asosiy muammo').fill('Bo‘g‘im og‘rig‘i');
  await d.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Bo‘g‘im og‘rig‘i')).toBeVisible();

  await page.goto('/vazifalar');
  await expect(page.getByRole('region', { name: 'Keyingi' }).getByText('E2E Most Zakaz')).toBeVisible();
});

test('leads: kanban and list views with a total over the whole filter', async ({ page }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Lidlar' }).click();
  await expect(page.getByRole('region', { name: 'Yangi lead' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Most zakaz' })).toBeVisible();
  // Closed leads stay on the board with no time limit: both views count the same leads.
  const kanbanTotal = await page.getByText(/Jami: \d+ ta/).innerText();
  await page.getByRole('link', { name: 'Ro‘yxat' }).click();
  await expect(page.getByRole('columnheader', { name: 'Etap' })).toBeVisible();
  await expect(page.getByText(/Jami: \d+ ta/)).toHaveText(kanbanTotal);
  await page.getByRole('button', { name: 'Filtr' }).click();
  await page.getByLabel('Etap').selectOption({ label: 'Atkaz' });
  await page.getByRole('button', { name: 'Qo‘llash' }).click();
  await expect(page).toHaveURL(/etap=refused/);
  await expect(page.locator('tbody tr').first()).toContainText('Atkaz');
});

test('tasks: three columns, add and complete a personal task', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar');
  for (const c of ['Muddati o‘tgan', 'Bugun', 'Keyingi'])
    await expect(page.getByRole('region', { name: c })).toBeVisible();
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const d = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await d.getByLabel('Nima qilish kerak?').fill('E2E shaxsiy vazifa');
  await d.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await d.getByRole('button', { name: 'Qo‘shish' }).click();
  const later = page.getByRole('region', { name: 'Keyingi' });
  await expect(later.getByText('E2E shaxsiy vazifa')).toBeVisible();
  await later.getByRole('button', { name: /Bajarildi: E2E shaxsiy vazifa/ }).click();
  await expect(later.getByText('E2E shaxsiy vazifa')).toHaveCount(0);
});

test('analytics: funnel from lead to order', async ({ page }) => {
  await login(page);
  await page.goto('/analitika?davr=30');
  await expect(page.getByText('Voronka: mijozdan buyurtmagacha')).toBeVisible();
  for (const s of ['1. Lid keldi', '2. Qo‘ng‘iroq qilindi', '3. Bog‘lanildi (gaplashdik)', '4. Buyurtma tasdiqlandi'])
    await expect(page.getByText(s)).toBeVisible();
  await expect(page.getByText('Manba bo‘yicha')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Eng yaxshi qo‘ng‘iroq vaqti/ })).toBeVisible();
  await expect(page.getByText('Eng yaxshi soatlar')).toBeVisible();
  await page.getByRole('link', { name: 'Sotuv %' }).click();
  await expect(page).toHaveURL(/vaqt=sotuv/);
  await expect(page).toHaveURL(/davr=30/);
});

test('webhook: token required; a valid form creates a lead', async ({ request }) => {
  const bad = await request.post('/api/inbound/demo-telegram', {
    data: { name: 'X', phone: '901234567' },
    headers: { 'x-ajr-token': 'wrong' },
  });
  expect(bad.status()).toBe(401);
  const ok = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    data: { message: { contact: { phone_number: '+998933219876', first_name: 'Telegram', last_name: 'Mijoz' } } },
  });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ ok: true, status: 'created' });
  const again = await request.post('/api/inbound/demo-telegram?token=demo-token', {
    form: { name: 'Telegram Mijoz', phone: '93 321 98 76' },
  });
  expect(await again.json()).toMatchObject({ status: 'duplicate' });
});

test('settings: admin only', async ({ page }) => {
  await login(page);
  await page.goto('/sozlamalar');
  await expect(page).toHaveURL(/\/$/);
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await expect(page.getByRole('heading', { name: 'Foydalanuvchilar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Oylik qoidasi' })).toBeVisible();
});

test('ROP: room plan, workdays and assigning an unassigned lead', async ({ page }) => {
  await login(page, 'rop');
  await expect(page.getByRole('heading', { name: /Xona rejasi/ })).toBeVisible();
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Xona' }).click();
  const plan = page.getByLabel('Kamola Nazarova: shu oy rejasi');
  await plan.fill('27 000 000');
  await plan.locator('..').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByRole('status')).toHaveText('Reja saqlandi');
  await expect(plan).toHaveValue('27 000 000');

  await page.goto('/lidlar?view=list&masul=none');
  const first = page.locator('tbody tr').first().getByRole('link');
  const name = await first.innerText();
  await first.click();
  await expect(page.getByText('Biriktirilmagan')).toBeVisible();
  await page.getByRole('button', { name: 'Biriktirish' }).click();
  await page.getByLabel('Operatorni tanlang').selectOption({ label: 'Kamola Nazarova' });
  await expect(page.getByText('Kamola Nazarova').first()).toBeVisible();
  await expect(page.getByText(/Mas’ul: Kamola Nazarova/)).toBeVisible();

  // The operator now sees the lead; the other operator does not.
  await login(page, 'operator2');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.locator('tbody tr').first()).toContainText(name);
  await login(page, 'operator');
  await page.goto(`/lidlar?view=list&q=${encodeURIComponent(name)}`);
  await expect(page.getByText('Lid topilmadi')).toBeVisible();
});

test('Keyingi lid: opens the next piece of work and skips the lead on screen', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Keyingi lid' }).first().click();
  await expect(page).toHaveURL(/\/lid\/.+keyingi=/);
  await expect(page.getByText(/Navbatdagi ish:/)).toBeVisible();
  const first = new URL(page.url()).pathname;
  await page.getByRole('main').getByRole('link', { name: 'Keyingi lid' }).click();
  await page.waitForURL((u) => u.pathname.startsWith('/lid/') && u.pathname !== first);
  await expect(page.getByText(/Navbatdagi ish:/)).toBeVisible();
});

test('Lidlar panel: Ctrl+K search, Sabablar, Tanlash closes several leads', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar?view=list');
  // Ctrl+K: find by name, Enter opens the card.
  const first = (await page.locator('tbody tr').first().getByRole('link').innerText()).trim();
  await page.keyboard.press('Control+k');
  const dlg = page.getByRole('dialog', { name: 'Lid qidirish' });
  await dlg.getByRole('combobox').fill(first.slice(0, 6));
  await expect(dlg.getByRole('option').first()).toBeVisible();
  await dlg.getByRole('combobox').press('Enter');
  await expect(page).toHaveURL(/\/lid\//);

  // Sabablar: filter by a lost reason.
  await page.goto('/lidlar?view=list');
  await page.getByRole('button', { name: 'Sabablar' }).click();
  const reason = page.getByRole('dialog', { name: 'Sabablar' }).getByRole('button').first();
  const label = (await reason.locator('span').first().innerText()).trim();
  await reason.click();
  await expect(page).toHaveURL(/sabab=/);
  await expect(page.getByRole('button', { name: `Olib tashlash: ${label}` })).toBeVisible();

  // Tanlash: close two Ko‘tarmadi leads as Atkaz.
  await page.goto('/lidlar?view=list&etap=no_answer');
  const total = Number((await page.getByText(/Jami: \d+ ta/).innerText()).match(/\d+/)![0]);
  await page.getByRole('button', { name: 'Tanlash' }).click();
  await expect(page).toHaveURL(/tanlash=1/);
  const boxes = page.getByRole('checkbox', { name: /^Tanlash:/ });
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  const bar = page.getByRole('region', { name: 'Tanlangan lidlar' });
  await expect(bar).toContainText('2 ta tanlandi');
  await bar.getByLabel('Yopish sababi').selectOption({ label: 'Atkaz — Qimmat' });
  await bar.getByRole('button', { name: '2 ta lidni yopish' }).click();
  await bar.getByRole('button', { name: 'Ha, 2 ta lidni yopish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 ta lid yopildi' })).toBeVisible();
  await expect(page.getByText(`Jami: ${total - 2} ta`)).toBeVisible();
});

test('ROP: Tanlash gives several leads to an operator', async ({ page }) => {
  await login(page, 'rop');
  await page.goto('/lidlar?view=list&masul=none&tanlash=1');
  await page.getByRole('checkbox', { name: 'Sahifadagi hammasini tanlash' }).check();
  const bar = page.getByRole('region', { name: 'Tanlangan lidlar' });
  await bar.getByLabel('Operatorga berish').selectOption({ label: 'Dilnoza Karimova' });
  await expect(page.getByRole('status').filter({ hasText: /ta lid Dilnoza Karimovaga berildi/ })).toBeVisible();
  await expect(page.getByText('Lid topilmadi')).toBeVisible();
});

test('Excel: ROP checks then imports a file; export only for ROP / admin', async ({ page }) => {
  await login(page);
  expect((await page.request.get('/api/eksport')).status()).toBe(403);

  await login(page, 'rop');
  const exp = await page.request.get('/api/eksport?etap=new');
  expect(exp.status()).toBe(200);
  expect(exp.headers()['content-type']).toContain('spreadsheetml');
  expect((await page.request.get('/api/shablon')).status()).toBe(200);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Lidlar');
  ws.addRow(['Ism', 'Telefon', 'Mahsulot', 'Viloyat', 'Manzil', 'Sana', 'Etap']);
  ws.addRow(['Excel Birinchi', '90 765 43 21', 'Kids', 'Buxoro', '', '15.11.2026', 'Yangi lead']);
  ws.addRow(['Excel Ikkinchi', '90 765 43 22', '', '', '', '', 'Atkaz']);
  ws.addRow(['Yomon', '12', '', '', '', '', '']);
  const file = { name: 'lidlar.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer()) };

  await page.goto('/lidlar');
  await page.getByRole('link', { name: 'Import' }).click();
  await page.getByLabel(/Excel fayl/).setInputFiles(file);
  await page.getByRole('button', { name: 'Tekshirish' }).click();
  await expect(page.getByText('Tekshiruv natijasi (saqlanmadi)')).toBeVisible();
  await expect(page.getByText('Telefon noto‘g‘ri')).toBeVisible();
  await page.getByRole('button', { name: 'Import qilish' }).click();
  await expect(page.getByRole('status').filter({ hasText: '2 ta lid qo‘shildi' })).toBeVisible();
  await page.goto('/lidlar?view=list&q=Excel');
  await expect(page.getByText('Jami: 2 ta')).toBeVisible();
});

test('telephony: MicroSIP link on the card; PBX result marks Ko‘tarmadi and shows in history', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const tel = page.locator('section').filter({ hasText: 'Telefoniya (MicroSIP' });
  await tel.getByRole('button', { name: /Token yaratish|Yangi token/ }).click();
  const tokenCode = tel.getByText('Token (X-Ajr-Token yoki ?token=):').locator('..').locator('code');
  await expect(tokenCode).toBeVisible();
  const token = (await tokenCode.innerText()).trim();

  const users = page.locator('section').filter({ hasText: 'Foydalanuvchilar' });
  await users.locator('li', { hasText: 'Dilnoza Karimova' }).getByRole('button', { name: 'Tahrirlash' }).click();
  await page.getByLabel('Ichki raqam (MicroSIP)').fill('101');
  await page.getByRole('dialog').getByRole('button', { name: 'Saqlash' }).click();
  await expect(users.getByText('☎ 101')).toBeVisible();

  expect((await page.request.post('/api/telephony', { data: { call_id: 'x' }, headers: { 'x-ajr-token': 'wrong' } })).status()).toBe(401);

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Telefon Mijoz');
  await dialog.getByLabel('Telefon').fill('97 444 55 66');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Telefon Mijoz' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Qo‘ng‘iroq qilish' })).toHaveAttribute('href', 'sip:+998974445566');

  const r = await page.request.post('/api/telephony', {
    headers: { 'x-ajr-token': token },
    form: { uniqueid: 'e2e-call-1', src: '101', dst: '974445566', disposition: 'NO ANSWER', billsec: '0' },
  });
  expect(r.status()).toBe(200);
  expect(await r.json()).toMatchObject({ ok: true, auto_no_answer: true });
  await page.reload();
  await expect(page.getByText(/Chiquvchi qo‘ng‘iroq · javob bermadi/)).toBeVisible();
  await expect(page.getByText(/Ko‘tarmadi · 1\/5 urinish/)).toBeVisible();
});
