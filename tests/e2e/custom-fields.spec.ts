// Backend plan step 7: the admin adds an extra field; it is filled in the lead card.
import { expect, login, test } from './helpers';

test('admin adds an extra field; the card fills and shows it', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const card = page.locator('section').filter({ hasText: 'Qo‘shimcha maydonlar' });
  await card.getByLabel('Maydon nomi').fill('Shahar');
  await card.getByLabel('Kod (lotin, o‘zgarmaydi)').fill('shahar_e2e');
  await card.getByLabel('Turi').selectOption('select');
  await card.getByLabel('Variantlar (vergul bilan)').fill('Toshkent, Samarqand');
  await card.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(card.getByText('Ro‘yxatdan tanlash: Toshkent, Samarqand')).toBeVisible();

  await page.goto('/lidlar?view=list');
  await page.locator('a[href^="/lid/"]').first().click();
  await page.getByRole('button', { name: 'Tahrirlash' }).click();
  const d = page.getByRole('dialog', { name: 'Mijoz ma’lumoti' });
  await d.getByLabel('Shahar').selectOption('Samarqand');
  await d.getByRole('button', { name: 'Saqlash' }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('definition').filter({ hasText: 'Samarqand' })).toBeVisible();

  // turn it off again for the other tests
  await page.goto('/sozlamalar');
  await card.getByRole('button', { name: 'O‘chirish: Shahar' }).click();
  await expect(card.getByRole('button', { name: 'Yoqish: Shahar' })).toBeVisible();
});
