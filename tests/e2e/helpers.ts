import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'demo12345';

export async function login(page: Page, user: 'operator' | 'operator2' | 'rop' | 'admin' = 'operator') {
  await page.context().clearCookies();
  await page.goto('/kirish');
  await page.getByLabel('Login').fill(user);
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page).toHaveURL(/\/$/);
}
