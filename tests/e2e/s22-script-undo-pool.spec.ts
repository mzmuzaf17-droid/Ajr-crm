import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S22 (D-38): call script, undo of a stage change, lost leads pool.

test('operator reads the call script in the lead card (AC-140)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=navbat');
  await page.getByRole('link', { name: 'Ochish' }).click();
  await page.getByRole('button', { name: /Qo‘ng‘iroq skripti/ }).click();
  await expect(page.getByTestId('script')).toContainText('Salomlashish');
});

test('a stage change can be undone for 30 seconds (AC-141)', async ({ page }) => {
  await login(page, USERS.kamola);
  await page.goto('/mijozlar?v=royxat&etap=new');
  await page.locator('tbody tr a').first().click();
  const stages = page.getByRole('group', { name: 'Etaplar' });
  await expect(stages.locator('[aria-current="step"]')).toContainText('Yangi');
  await stages.getByRole('button', { name: /Ko‘tarmadi/ }).click();
  await expect(stages.locator('[aria-current="step"]')).toContainText('Ko‘tarmadi');
  const bar = page.getByTestId('undo-bar');
  await expect(bar).toContainText('«Ko‘tarmadi» etapiga o‘tkazildi');
  await page.screenshot({ path: 'test-results/ui/qaytarish.png' });
  await bar.getByRole('button', { name: /Qaytarish/ }).click();
  await expect(stages.locator('[aria-current="step"]')).toContainText('Yangi');
  await expect(page.getByTestId('undo-bar')).toHaveCount(0);
  await expect(page.getByText(/Qaytarildi: Ko‘tarmadi → Yangi/)).toBeVisible();
});

test('manager gives a lost lead from the pool back to an operator (AC-142)', async ({ page }) => {
  await login(page, USERS.manager);
  await page.getByRole('link', { name: 'Yo‘qotilganlar' }).click();
  await page.getByRole('link', { name: 'Hammasi', exact: true }).click();
  await expect(page).toHaveURL(/davr=hammasi/);
  await expect(page.getByRole('link', { name: 'Hammasi', exact: true })).toHaveClass(/bg-primary/);
  const rows = page.getByTestId('pool').locator('tbody tr');
  const before = await rows.count();
  expect(before).toBeGreaterThan(0);
  const name = (await rows.first().locator('a').textContent())!.trim();
  await rows.first().getByRole('checkbox').check();
  await page.getByLabel('Operator').selectOption({ label: 'Dilnoza Karimova' });
  await page.getByLabel('Sabab (tarixga yoziladi)').fill('Aksiya boshlandi, qayta taklif');
  await page.getByRole('button', { name: 'Qayta ishlashga berish' }).click();
  await expect(page.getByText('1 ta lid qayta ochildi va operatorga berildi')).toBeVisible();
  await expect(page.getByTestId('pool').getByRole('link', { name, exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'test-results/ui/hovuz.png' });
});

test('operators do not see the pool', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/yoqotilganlar');
  await expect(page).not.toHaveURL(/yoqotilganlar/);
  await expect(page.getByTestId('next-lead')).toBeVisible();
});
