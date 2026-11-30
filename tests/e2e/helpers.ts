import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'demo12345';
export const USERS = {
  dilnoza: '901111111',
  kamola: '902222222',
  manager: '900000003',
  director: '900000002',
  admin: '900000001',
};

export async function login(page: Page, phone: string) {
  await page.context().clearCookies();
  await page.goto('/kirish');
  await page.getByLabel('Telefon').fill(phone);
  await page.getByLabel('Parol').fill(PASSWORD);
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page).not.toHaveURL(/kirish/);
}
