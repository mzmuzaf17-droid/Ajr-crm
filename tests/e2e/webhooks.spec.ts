// Backend plan step 9: the admin adds a webhook (key shown once) and a "stage → task" rule.
import { expect, login, test } from './helpers';

test('admin adds a webhook and an automatic task rule, then turns them off', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const hooks = page.locator('section').filter({ hasText: 'Webhooklar' });
  await hooks.getByLabel('Webhook nomi').fill('E2E hook');
  await hooks.getByLabel('Manzil (https://)').fill('http://example.invalid/h');
  await hooks.getByRole('button', { name: 'Webhook qo‘shish' }).click();
  await expect(hooks.getByText('Manzil https:// bilan boshlansin')).toBeVisible();
  await hooks.getByLabel('Manzil (https://)').fill('https://example.invalid/h');
  await hooks.getByRole('button', { name: 'Webhook qo‘shish' }).click();
  await expect(hooks.getByText('Kalitni hozir nusxalab oling')).toBeVisible();
  await expect(hooks.getByText('https://example.invalid/h')).toBeVisible();

  const rules = page.locator('section').filter({ hasText: 'Avtomatik vazifalar' });
  await rules.getByLabel('Etapga o‘tganda').selectOption('almost');
  await rules.getByLabel('Vazifa matni').fill('E2E: shartnomani tekshirish');
  await rules.getByLabel('Necha soatdan keyin').fill('3');
  await rules.getByRole('button', { name: 'Qoida qo‘shish' }).click();
  await expect(rules.getByText('E2E: shartnomani tekshirish')).toBeVisible();

  await hooks.getByRole('button', { name: 'O‘chirish: E2E hook' }).click();
  await expect(hooks.getByRole('button', { name: 'Yoqish: E2E hook' })).toBeVisible();
  await rules.getByRole('button', { name: 'O‘chirish: E2E: shartnomani tekshirish' }).click();
  await expect(rules.getByRole('button', { name: 'Yoqish: E2E: shartnomani tekshirish' })).toBeVisible();
});
