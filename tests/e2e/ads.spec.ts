// B4.1 (docs/loyiha.md 17): ad spend by source, real price of a lead and of an order.
import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

const form = (page: Page) => page.getByRole('region', { name: 'Xarajat yozish' });
const list = (page: Page) => page.getByRole('region', { name: 'Yozilgan xarajatlar' });
const line = (page: Page, name: string) => page.locator(`[data-ad-line="${name}"]`);

test('B4.1: the admin writes the spend, the prices follow; a written day is replaced only on purpose', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await login(page, 'admin');
  await page.goto('/reklama?davr=bugun');
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');
  await expect(page.getByTestId('ad-kpis')).toContainText('—');

  await form(page).getByLabel('Manba').selectOption({ label: 'Sayt formasi' });
  await form(page).getByLabel('Jami summa, so‘m').fill('300000');
  await expect(form(page).getByLabel('Jami summa, so‘m')).toHaveValue(/^300\s000$/);
  await form(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(form(page).getByRole('status')).toHaveText('Saqlandi');
  await expect(line(page, 'Sayt formasi')).toContainText(/300\s000/);
  await expect(line(page, 'Sayt formasi')).toContainText('1 / 1');
  await expect(list(page).getByRole('listitem')).toHaveCount(1);

  // The same day again: asks first, then replaces.
  await form(page).getByLabel('Jami summa, so‘m').fill('450000');
  await form(page).getByRole('button', { name: 'Saqlash' }).click();
  await expect(form(page).getByRole('alert')).toContainText('1 kunga xarajat yozilgan');
  await expect(line(page, 'Sayt formasi')).toContainText(/300\s000/);
  await form(page).getByRole('button', { name: 'Almashtirish' }).click();
  await expect(line(page, 'Sayt formasi')).toContainText(/450\s000/);
  await expect(list(page).getByRole('listitem')).toHaveCount(1);

  // Two presses delete it.
  await list(page)
    .getByRole('button', { name: /o‘chirish$/ })
    .click();
  await list(page)
    .getByRole('button', { name: /rostdan/ })
    .click();
  await expect(list(page)).toContainText('Shu davrda xarajat yozilmagan');
  expect(errors).toEqual([]);
});

test('B4.1: the report of 30 days: ads apart from free sources, fits both desktop sizes in both looks', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/reklama?davr=30');
  await expect(line(page, 'Facebook forma')).toContainText('29 / 30');
  await expect(line(page, 'Facebook forma')).toContainText('%');
  await expect(line(page, 'Reklama jami')).toBeVisible();
  // Leads of the free source are in "Hamma manbalar" only.
  const leads = async (name: string) => Number(await line(page, name).locator('td').nth(2).innerText());
  const free = await leads('Sayt formasi');
  expect(free).toBeGreaterThan(0);
  expect(await leads('Hamma manbalar')).toBeGreaterThanOrEqual((await leads('Reklama jami')) + free);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const size of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 375, height: 800 },
    ]) {
      await page.setViewportSize(size);
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      expect(wide, `${colorScheme} ${size.width}`).toBe(false);
    }
  }
});

test('B4.1: the ROP reads the report but writes nothing; an operator does not see the page', async ({ page }) => {
  await login(page, 'rop');
  await page.goto('/reklama?davr=30');
  await expect(line(page, 'Facebook forma')).toBeVisible();
  await expect(list(page).getByRole('listitem').first()).toBeVisible();
  await expect(list(page).getByRole('button')).toHaveCount(0);
  await expect(form(page)).toHaveCount(0);

  await login(page);
  await expect(page.getByRole('link', { name: 'Reklama' })).toHaveCount(0);
  await page.goto('/reklama');
  await expect(page).not.toHaveURL(/reklama/);
});
