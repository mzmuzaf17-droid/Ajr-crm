import { clientPane, expect, login, newLeadCard, orderPath, orderRow, orderWindow, placeOrder, test } from './helpers';

/** docs/loyiha.md 4.6, B2.3: three price tables, changed in Sozlamalar. */

test('B2.3 the admin changes a price: the order window and the profile follow, a wrong table is refused', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const two = page.getByLabel('Lead: 2 dona (so‘m)');
  const bar = page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' });
  await expect(two).toHaveValue('700 000');
  await expect(page.getByLabel('Baza: 7+ dona, har biri (so‘m)')).toHaveValue('225 000');

  // A zero too many: 2 pieces dearer than 3.
  await two.fill('7200000');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar.getByRole('alert')).toHaveText('Lead: 3 dona 2 donadan arzon chiqyapti');
  await two.fill('');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar.getByRole('alert')).toHaveText('Narxlar jadvalida hamma katakni to‘ldiring');
  await two.fill('720000');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);

  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto('/profil');
  const table = page.getByRole('table', { name: 'Soniga qarab narx' });
  await expect(table.getByRole('row', { name: /^2 dona/ })).toContainText('720 000');
  // No column is cut off at the edge of its box.
  expect(await table.evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(0);
  await login(page);
  await newLeadCard(page, 'E2E Narx Sinov', '97 004 72 01');
  await clientPane(page).getByRole('button', { name: 'Buyurtma urish' }).click();
  const w = orderWindow(page);
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Men' }).click();
  await expect(w.getByLabel(/^Jami/)).toHaveValue('400 000');
  await w.getByRole('button', { name: 'Qo‘shish: AJR Sedana Women' }).click();
  await expect(w.getByLabel(/^Jami/)).toHaveValue('720 000');

  // Back, for the other tests.
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await two.fill('700000');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);
});

test('B2.3 the profile of the logistics opens without the price table', async ({ page }) => {
  await login(page, 'logistika');
  await page.goto('/profil');
  await expect(page.getByText('Mahsulotlar va narxlar')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Soniga qarab narx' })).toHaveCount(0);
});

test('B2.3 the ROP is told when a client put into the Baza has not bought before', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/baza');
  await page.getByRole('button', { name: 'Bazaga mijoz qo‘shish' }).first().click();
  const add = page.getByRole('dialog', { name: 'Bazaga mijoz qo‘shish' });
  await add.getByLabel('Mijoz ismi').fill('E2E Birinchi Baza');
  await add.getByLabel('Telefon').fill('97 004 73 01');
  await add.getByRole('button', { name: 'Bazaga qo‘shish' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'E2E Birinchi Baza' })).toBeVisible();
  await clientPane(page).getByRole('button', { name: 'Buyurtma urish' }).click();
  await placeOrder(page, { product: 'AJR Sedana Men', qty: 2 });
  await expect(orderPath(page)).toBeVisible();
  await expect(page.getByText('birinchi buyurtma')).toHaveCount(0);

  await login(page, 'rop');
  await page.goto('/tasdiqlash');
  const row = orderRow(page, 'E2E Birinchi Baza');
  await expect(row).toContainText('Baza narxi · CRM’da birinchi buyurtma');
  await row.getByRole('link', { name: 'E2E Birinchi Baza' }).first().click();
  await page.waitForURL(/\/lid\//);
  await expect(orderPath(page)).toContainText('550 000 so‘m · Baza narxi · CRM’da birinchi buyurtma');
});
