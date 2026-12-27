import { expect, login, test } from './helpers';

/** U41: "Mening profilim" is about the person: phone and photo; prices, the look and a second "Chiqish" are gone. */

// A 2×1 PNG: the browser makes a square JPEG of it.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAD0lEQVR4nGM4kWJklHICAAmZAr3AzgZ/AAAAAElFTkSuQmCC',
  'base64',
);

test('U41 profile: my phone and photo are saved, shown in the panel, and can be taken away', async ({ page }) => {
  await login(page);
  await page.goto('/profil');
  await expect(page.getByRole('main').getByRole('button', { name: 'Chiqish' })).toHaveCount(0);
  await expect(page.getByText('Mahsulotlar va narxlar')).toHaveCount(0);

  await page.getByRole('button', { name: 'Telefon qo‘shish' }).click();
  const field = page.getByRole('main').getByLabel('Telefon', { exact: true });
  await field.fill('90 123');
  await field.press('Enter');
  await expect(page.getByRole('main').getByRole('alert')).toContainText('to‘liq yozing');
  await field.fill('90 123 45 67');
  await page.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('+998 90 123 45 67')).toBeVisible();

  const photos = page.locator('img[src^="/api/rasm/"]');
  await expect(photos).toHaveCount(0);
  await page.getByLabel('Rasm fayli').setInputFiles({ name: 'men.png', mimeType: 'image/png', buffer: PNG });
  await expect(photos).toHaveCount(2);
  const src = (await photos.first().getAttribute('src'))!;
  const got = await page.request.get(src);
  expect([got.status(), got.headers()['content-type']]).toEqual([200, 'image/jpeg']);

  await page.getByLabel('Rasm fayli').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.getByRole('main').getByRole('alert')).toContainText('JPG yoki PNG');

  // A person of no common room, and nobody at all, do not get it.
  await login(page, 'logistika');
  expect((await page.request.get(src)).status()).toBe(404);
  await page.context().clearCookies();
  expect((await page.request.get(src)).status()).toBe(401);

  await login(page);
  await page.goto('/profil');
  await expect(page.getByText('+998 90 123 45 67')).toBeVisible();
  await page.getByRole('button', { name: 'Rasmni o‘chirish' }).click();
  await expect(photos).toHaveCount(0);
});

test('U41 the folded panel opens by the logo; the "Yangi lead" column has its own button', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const panel = page.getByRole('complementary', { name: 'Yon panel' });
  await panel.getByRole('button', { name: 'Panelni yig‘ish' }).click();
  await expect(panel.getByRole('button', { name: 'Panelni ochish' })).toBeFocused();
  await panel.getByRole('button', { name: 'Panelni ochish' }).locator('img').click();
  await expect(panel.getByText('AJR CRM')).toBeVisible();

  const add = page.getByRole('region', { name: 'Yangi lead' }).getByRole('button', { name: 'Yangi lid' });
  await add.click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await expect(dialog.getByLabel('Mijoz ismi')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(add).toBeFocused();
});
