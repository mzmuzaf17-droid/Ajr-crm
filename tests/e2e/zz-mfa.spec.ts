import { expect, test } from '@playwright/test';
import { Secret, TOTP } from 'otpauth';
import { login, PASSWORD, USERS } from './helpers';

// Runs last: it turns on two-step login for the demo admin (spec 9.8, AC-63).
test('admin turns on two-step login; next login asks for the code', async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto('/mfa');
  const secret = (await page.locator('code').first().textContent())!.trim();
  const code = () => new TOTP({ secret: Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
  await page.getByLabel('Ilovadagi kod').fill('000000');
  await page.getByRole('button', { name: 'Yoqish' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Kod noto‘g‘ri' })).toBeVisible();
  await page.getByLabel('Ilovadagi kod').fill(code());
  await page.getByRole('button', { name: 'Yoqish' }).click();
  await expect(page).toHaveURL(/sozlamalar/);

  await page.context().clearCookies();
  await page.goto('/kirish');
  await page.getByLabel('Telefon').fill(USERS.admin);
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page).toHaveURL(/kirish\/kod/);
  await page.goto('/sozlamalar');
  await expect(page).toHaveURL(/kirish/);
  await page.goto('/kirish/kod');
  await page.getByLabel('Kod').fill(code());
  await page.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(page).toHaveURL(/lidlar/);
  await page.goto('/sozlamalar');
  await expect(page.getByRole('heading', { name: 'Sozlamalar' })).toBeVisible();
});
