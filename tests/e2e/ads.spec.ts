// B4.1 (docs/loyiha.md 17): ad spend by source, real price of a lead and of an order.
import type { Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { expect, login, test } from './helpers';

const form = (page: Page) => page.getByRole('region', { name: 'Xarajat yozish' });
const list = (page: Page) => page.getByRole('region', { name: 'Yozilgan xarajatlar' });
const line = (page: Page, name: string) => page.locator(`[data-ad-line="${name}"]`);

test('B4.1: the admin writes the spend, the prices follow; a written day is replaced only on purpose', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await login(page, 'admin');
  await page.goto('/reklama?davr=bugun');
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');
  await expect(page.getByTestId('ad-kpis')).toContainText('—');

  await form(page).getByLabel('Manba').selectOption({ label: 'Sayt formasi' });
  await form(page).getByLabel('Jami summa, so‘m').fill('300000');
  await expect(form(page).getByLabel('Jami summa, so‘m')).toHaveValue(/^300\s000$/);
  await form(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(form(page).getByRole('status')).toHaveText('Saqlandi');
  await expect(line(page, 'Sayt formasi')).toContainText(/300\s000/);
  await expect(line(page, 'Sayt formasi')).toContainText('1 / 1');
  await expect(list(page).getByRole('listitem')).toHaveCount(1);

  // The same day again: asks first, then replaces.
  await form(page).getByLabel('Jami summa, so‘m').fill('450000');
  await form(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(form(page).getByRole('alert')).toContainText('1 kunga xarajat yozilgan');
  await expect(line(page, 'Sayt formasi')).toContainText(/300\s000/);
  await form(page).getByRole('button', { name: 'Almashtirish' }).click();
  await expect(line(page, 'Sayt formasi')).toContainText(/450\s000/);
  await expect(list(page).getByRole('listitem')).toHaveCount(1);

  // Two presses delete it.
  await list(page)
    .getByRole('button', { name: /o‘chirish$/ })
    .click();
  await list(page)
    .getByRole('button', { name: /rostdan/ })
    .click();
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');
  expect(errors).toEqual([]);
});

test('B4.1: the report of 30 days: ads apart from free sources, fits both desktop sizes in both looks', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/reklama?davr=30');
  await expect(line(page, 'Facebook forma')).toContainText('29 / 30');
  await expect(line(page, 'Facebook forma')).toContainText('%');
  await expect(line(page, 'Reklama jami')).toBeVisible();
  // Leads of the free source are in "Hamma manbalar" only.
  const leads = async (name: string) => Number(await line(page, name).locator('td').nth(2).innerText());
  const free = await leads('Sayt formasi');
  expect(free).toBeGreaterThan(0);
  expect(await leads('Hamma manbalar')).toBeGreaterThanOrEqual((await leads('Reklama jami')) + free);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 375, height: 800 },
    ]) {
      await page.setViewportSize(size);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wide, `${colorScheme} ${size.width}`).toBe(false);
    }
  }
});

test('B4.1: the ROP reads the report but writes nothing; an operator does not see the page', async ({ page }) => {
  await login(page, 'rop');
  await page.goto('/reklama?davr=30');
  await expect(line(page, 'Facebook forma')).toBeVisible();
  await expect(list(page).getByRole('listitem').first()).toBeVisible();
  await expect(list(page).getByRole('button')).toHaveCount(0);
  await expect(form(page)).toHaveCount(0);

  await login(page);
  await expect(page.getByRole('link', { name: 'Reklama' })).toHaveCount(0);
  await page.goto('/reklama');
  await expect(page).not.toHaveURL(/reklama/);
});

const xlsx = async (rows: unknown[][]) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Xarajat');
  for (const r of [['Sana', 'Manba', 'Summa'], ...rows]) ws.addRow(r);
  return {
    name: 'reklama.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from(await wb.xlsx.writeBuffer()),
  };
};

test('B4.6: spend from Excel: the check writes nothing, a wrong row stops the file, another sum asks first', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await login(page, 'admin');
  await page.goto('/reklama?dan=2026-02-01&gacha=2026-02-03');
  const box = page.getByRole('region', { name: 'Excel’dan yuklash' });
  const file = box.getByLabel('Excel fayl');
  const check = box.getByRole('button', { name: 'Tekshirish' });
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');

  await file.setInputFiles(
    await xlsx([
      ['01.02.2026', 'Sayt formasi', 100000],
      ['31.02.2026', 'Sayt formasi', 100000],
      ['02.02.2026', 'Notanish manba', 100000],
    ]),
  );
  await check.click();
  await expect(box.getByRole('alert')).toContainText('2 ta qatorda xato');
  await expect(box.getByRole('listitem')).toHaveText([/^3-qator: Sana noto‘g‘ri/, /^4-qator: Manba topilmadi/]);
  await expect(box.getByRole('button', { name: 'Yuklash' })).toHaveCount(0);

  await file.setInputFiles(
    await xlsx([
      ['01.02.2026', 'Sayt formasi', 100000],
      ['02.02.2026', 'sayt formasi', '250 000'],
    ]),
  );
  await expect(box.getByRole('alert')).toHaveCount(0);
  await check.click();
  await expect(box.getByTestId('spend-check')).toContainText(/Yangi kun2.*350\s000/);
  await page.reload();
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');

  await file.setInputFiles(
    await xlsx([
      ['01.02.2026', 'Sayt formasi', 100000],
      ['02.02.2026', 'Sayt formasi', 250000],
    ]),
  );
  await check.click();
  await box.getByRole('button', { name: 'Yuklash', exact: true }).click();
  await expect(box.getByRole('status')).toHaveText('2 kun yozildi');
  await expect(list(page).getByRole('listitem')).toHaveCount(2);
  await expect(line(page, 'Sayt formasi')).toContainText(/350\s000/);

  // The file grew during the month: one day is new, one has another sum, one is the same.
  await file.setInputFiles(
    await xlsx([
      ['01.02.2026', 'Sayt formasi', 100000],
      ['02.02.2026', 'Sayt formasi', 300000],
      ['03.02.2026', 'Sayt formasi', 0],
    ]),
  );
  await check.click();
  await expect(box.getByTestId('spend-check')).toContainText(/Yangi kun1.*almashadi1.*O‘zgarmagan1/);
  await box.getByRole('button', { name: 'Almashtirib yuklash' }).click();
  await expect(box.getByRole('status')).toHaveText('2 kun yozildi');
  await expect(line(page, 'Sayt formasi')).toContainText(/400\s000/);
  await expect(line(page, 'Sayt formasi')).toContainText('3 / 3');
  expect(errors).toEqual([]);

  const template = await page.request.get('/api/shablon/reklama');
  expect(template.status()).toBe(200);
  await login(page, 'rop');
  await page.goto('/reklama');
  await expect(page.getByRole('region', { name: 'Excel’dan yuklash' })).toHaveCount(0);
  expect((await page.request.get('/api/shablon/reklama')).status()).toBe(403);
});
