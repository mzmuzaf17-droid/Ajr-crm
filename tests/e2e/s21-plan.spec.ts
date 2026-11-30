import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S21 (D-38): plan, rating, attendance.

test('operator sees the plan and the room rating; "Keldim" records arrival (AC-131, AC-132, AC-133)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/'); // S23: plan, rating and arrival are on the home page
  const plan = page.getByTestId('my-plan');
  await expect(plan).toContainText('Tasdiqlangan buyurtmalar');
  await expect(plan).toContainText(/\/ 20/);
  await expect(page.getByTestId('rating').getByRole('listitem').filter({ hasText: '(siz)' })).toHaveCount(1);
  if (await page.getByTestId('arrive').count()) {
    await page.getByTestId('arrive').getByRole('button', { name: 'Keldim' }).click();
    await expect(page.getByTestId('arrive')).toHaveCount(0);
  }
  await page.screenshot({ path: 'test-results/ui/reja-reyting.png' });

  await login(page, USERS.manager);
  await page.goto('/xona');
  await expect(page.getByTestId('attendance').filter({ hasText: /Keldi \d\d:\d\d/ }).first()).toBeVisible();
  await expect(page.getByTestId('attendance').filter({ hasText: 'Reja:' }).first()).toBeVisible();
});

test('admin sets a monthly plan in settings (AC-130)', async ({ page }) => {
  await login(page, USERS.admin);
  await page.goto('/sozlamalar?bolim=rejalar');
  const orders = page.getByLabel('Kamola Nazarova: buyurtma rejasi');
  await orders.fill('25');
  await orders.locator('xpath=ancestor::form').getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Saqlandi')).toBeVisible();

  await login(page, USERS.kamola);
  await page.goto('/'); // S23: plan, rating and arrival are on the home page
  await expect(page.getByTestId('my-plan')).toContainText(/\/ 25/);
});
