import { expect, login, newLeadCard, orderWindow, test } from './helpers';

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
  await page.keyboard.press('b');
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
