import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S20 (D-38): CSV import — preview writes nothing, import creates leads, repeat is skipped.

const csv = ['Ism;Telefon;Mahsulot;Viloyat', 'Import Sinov Bir;93 555 10 01;Qora Sedana;Toshkent', 'Import Sinov Ikki;+998935551002;Omega;', 'Xato Raqam;123;;'].join('\n');
const file = { name: 'lidlar.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) };

test('manager previews, imports and re-imports a CSV (AC-120, AC-121, AC-122)', async ({ page }) => {
  await login(page, USERS.manager);
  await page.getByRole('link', { name: 'Import' }).click();
  await expect(page).toHaveURL(/\/import/);
  await page.getByLabel('Fayl').setInputFiles(file);
  await page.getByRole('button', { name: 'Ko‘rib chiqish' }).click();
  const result = page.getByTestId('import-result');
  await expect(result).toContainText('hali hech narsa yozilmadi');
  await expect(result.getByText('Yangi mijoz').locator('..')).toContainText('2');
  await result.getByText('Xato qatorlar (1)').click();
  await expect(result).toContainText('4-qator: Telefon raqami noto‘g‘ri');
  await page.screenshot({ path: 'test-results/ui/import.png', fullPage: true });

  await page.getByRole('button', { name: '2 ta lidni import qilish' }).click();
  await expect(result).toContainText('Import tugadi: 2 ta lid yaratildi.');
  await expect(page.getByTestId('imports')).toContainText('lidlar.csv');

  await page.goto('/xona');
  await expect(page.getByText('Import Sinov Bir')).toBeVisible();

  await page.goto('/import');
  await page.getByLabel('Fayl').setInputFiles(file);
  await page.getByRole('button', { name: 'Ko‘rib chiqish' }).click();
  await expect(page.getByTestId('import-result').getByText('Avval yuklangan').locator('..')).toContainText('2');
  await expect(page.getByRole('button', { name: /lidni import qilish/ })).toHaveCount(0);
});

test('operator cannot import', async ({ page }) => {
  await login(page, USERS.dilnoza);
  const res = await page.request.post('/api/import', { multipart: { file, mode: 'preview' } });
  expect(res.status()).toBe(403);
});
