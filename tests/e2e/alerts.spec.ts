// MVP step 8 (docs/loyiha.md 17): alerts in the CRM bell; admin sets a Telegram chat id.
import { expect, login, test } from './helpers';

test('ROP sees the 30-minute alert in the bell', async ({ page }) => {
  await login(page, 'rop');
  await page.getByRole('button', { name: /Bildirishnomalar/ }).click();
  const box = page.getByRole('dialog', { name: 'Bildirishnomalar' });
  await expect(box.getByRole('link', { name: /yangi lidga 30 daqiqadan beri qo‘ng‘iroq qilinmadi/ })).toBeVisible();
});

test('admin sets a Telegram chat id; a wrong one is refused', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const users = page.locator('section').filter({ hasText: 'Foydalanuvchilar' });
  await users.locator('li', { hasText: 'Bobur Aliyev' }).getByRole('button', { name: 'Tahrirlash' }).click();
  const dialog = page.getByRole('dialog', { name: 'Foydalanuvchini tahrirlash' });
  await dialog.getByLabel('Telegram chat ID').fill('salom');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog.getByText('Telegram chat ID faqat raqamlardan iborat bo‘lsin')).toBeVisible();
  await dialog.getByLabel('Telegram chat ID').fill('123456789');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(dialog).toBeHidden();
  await users.locator('li', { hasText: 'Bobur Aliyev' }).getByRole('button', { name: 'Tahrirlash' }).click();
  await expect(page.getByRole('dialog', { name: 'Foydalanuvchini tahrirlash' }).getByLabel('Telegram chat ID')).toHaveValue('123456789');
});
