import { expect, login, test } from './helpers';

test.use({ timezoneId: 'America/Los_Angeles' });

test('Tasks board reschedules by keyboard and saves the exact Tashkent time', async ({ page }) => {
  await login(page);
  await page.goto('/vazifalar');
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const add = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await add.getByLabel('Nima qilish kerak?').fill('E2E aniq vaqt testi');
  await add.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Vaqtni o‘zgartirish: E2E aniq vaqt testi' });
  await expect(trigger).toBeVisible();
  await trigger.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Vazifa vaqtini o‘zgartirish' });
  await expect(dialog.getByText(/Toshkent vaqti/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await trigger.press('Enter');
  const future = new Date(Date.now() + 8 * 86_400_000).toISOString().slice(0, 10);
  await dialog.getByLabel('Sana').fill('2001-01-01');
  await dialog.getByRole('button', { name: 'Saqlash' }).press('Enter');
  await expect(dialog.getByRole('alert')).toContainText('Kelajakdagi sana');
  await dialog.getByLabel('Sana').fill(future);
  await dialog.getByLabel('Vaqt').fill('00:07');
  await dialog.getByRole('button', { name: 'Saqlash' }).press('Enter');
  await expect(dialog).toHaveCount(0);
  const later = page.getByRole('region', { name: 'Keyingi' });
  const card = later.getByRole('article').filter({ hasText: 'E2E aniq vaqt testi' });
  await expect(card).toContainText('00:07');
  await page.reload();
  await expect(card).toContainText('00:07');
});
