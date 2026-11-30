import { expect, test } from '@playwright/test';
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
  await expect(page.getByText('Tasdiqlangan buyurtmalar', { exact: true })).toBeVisible();
  await expect(page.getByText('Mening oyligim')).toBeVisible();
  await expect(page.getByText('Bugun qilinadigan ishlar')).toBeVisible();
  for (const item of ['Dashboard', 'Lidlar', 'Vazifalar', 'Analitika', 'AI agent']) {
    await expect(
      page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: item }),
    ).toBeVisible();
  }
});

test('new lead → Ko‘tarmadi → Buyurtma tasdiqlandi', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Sinov Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 12 34');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Kids' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();

  const panel = page.getByRole('dialog', { name: 'E2E Sinov Mijoz' });
  await expect(panel).toBeVisible();
  await expect(panel.getByText('Yangi', { exact: true })).toBeVisible();

  await panel.getByRole('button', { name: /^Ko‘tarmadi/ }).click();
  await expect(panel.getByRole('status')).toContainText('Ko‘tarmadi');
  await expect(panel.getByText(/Ko‘tarmadi — qayta urinish/)).toBeVisible();

  await panel.getByRole('button', { name: 'Raqamni ko‘rsatish' }).click();
  await expect(panel.getByRole('link', { name: /\+998 97 555 12 34/ })).toBeVisible();

  await panel.getByRole('button', { name: 'Buyurtma', exact: true }).click();
  await panel.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await panel.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await panel.getByRole('button', { name: 'Ko‘paytirish' }).click();
  await panel.getByLabel(/Jami summa \(4 dona\)/).fill('950000');
  await panel.getByLabel('Manzil').fill('Toshkent, Chilonzor');
  await panel.getByRole('button', { name: 'Buyurtmani tasdiqlash' }).click();
  await expect(panel.getByText('Buyurtma: 950 000 so‘m')).toBeVisible();
  await expect(panel.getByText('AJR Sedana Kids × 4')).toBeVisible();
});

test('"Gaplashdik" asks for a note; the lead moves to the task board', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Gaplashdik');
  await dialog.getByLabel('Telefon').fill('97 555 98 76');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  const panel = page.getByRole('dialog', { name: 'E2E Gaplashdik' });
  await panel.getByRole('button', { name: 'Gaplashdik' }).click();
  await panel.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await expect(panel.getByRole('alert')).toContainText('izoh');
  await panel.getByLabel('Nima gaplashdingiz?').fill('Narxini aytdim, ertaga qaror qiladi');
  await panel.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await panel.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('Gaplashdik');

  await page.goto('/vazifalar');
  await expect(page.getByRole('region', { name: 'Keyingi' }).getByText('E2E Gaplashdik')).toBeVisible();
});

test('leads: kanban and list views with a total over the whole filter', async ({ page }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Lidlar' }).click();
  await expect(page.getByRole('region', { name: 'Yangi' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'O‘ylab ko‘radi' })).toBeVisible();
  await page.getByRole('link', { name: 'Ro‘yxat' }).click();
  await expect(page.getByRole('columnheader', { name: 'Etap' })).toBeVisible();
  await expect(page.getByText(/Jami: \d+ ta/)).toBeVisible();
  await page.getByLabel('Etap').selectOption({ label: 'Rad etdi' });
  await page.getByRole('button', { name: 'Qidirish' }).click();
  await expect(page).toHaveURL(/etap=refused/);
  await expect(page.locator('tbody tr').first()).toContainText('Rad etdi');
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
