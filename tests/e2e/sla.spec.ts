// Backend plan step 5: the admin changes the first-response limit; the bell uses it.
import { expect, login, test } from './helpers';

test('admin changes the first-response limit; the bell shows it', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const field = page.getByLabel('Yangi lidga qo‘ng‘iroq (daqiqa)');
  await expect(field).toHaveValue('30');
  const bar = page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' });
  await field.fill('1,5');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar.getByRole('alert')).toContainText('Butun son');
  await field.fill('20');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toBeHidden();
  await page.reload();
  await page.getByRole('button', { name: /Bildirishnomalar/ }).click();
  await expect(page.getByRole('link', { name: /yangi lidga 20 daqiqadan beri/ })).toBeVisible();
  // put it back for the other tests
  await page.keyboard.press('Escape');
  await field.fill('30');
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toBeHidden();
});
