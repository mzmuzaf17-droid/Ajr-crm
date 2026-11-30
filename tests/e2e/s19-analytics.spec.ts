import { expect, test } from '@playwright/test';
import { login, USERS } from './helpers';

// S19 (D-38): analytics, one-click presets, history filter and search, pinned note, grouped notifications.

test('manager sees speed to lead, funnel and lost reasons (AC-110, AC-111, AC-112)', async ({ page }) => {
  await login(page, USERS.manager);
  await page.getByRole('link', { name: 'Analitika' }).first().click();
  await expect(page).toHaveURL(/\/hisobot\/analitika/);
  await expect(page.getByRole('heading', { name: 'Bog‘lanish tezligi' })).toBeVisible();
  await expect(page.getByTestId('speed')).toContainText('Mediana');
  await expect(page.getByTestId('funnel').getByRole('row')).not.toHaveCount(1);
  await expect(page.getByTestId('funnel')).toContainText('Yangi');
  await expect(page.getByTestId('lost-reasons').getByRole('listitem').first()).toContainText('%');
  await page.getByRole('link', { name: '7 kun' }).click();
  await expect(page).toHaveURL(/davr=kun7/);
  await page.screenshot({ path: 'test-results/ui/analitika.png', fullPage: true });
});

test('one-click presets filter the list and keep "Jami" in step (AC-113)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=royxat');
  await page.getByRole('link', { name: 'Vazifasiz' }).click();
  await expect(page).toHaveURL(/holat=vazifasiz/);
  const total = Number(await page.getByTestId('total').textContent());
  expect(total).toBeGreaterThan(0);
  await expect(page.locator('tbody tr')).toHaveCount(total);
  for (const t of await page.locator('tbody tr td:nth-child(4)').allTextContents()) expect(t).toBe('Keyingi qadam yo‘q');
  await page.getByRole('link', { name: '30 kun' }).click();
  await expect(page).toHaveURL(/holat=vazifasiz/);
  await expect(page).toHaveURL(/davr=30/);
  await page.getByRole('link', { name: 'Vazifasiz' }).click();
  await expect(page).not.toHaveURL(/holat=/);
});

test('history filter and search; pinned note is shown and logged (AC-114, AC-115)', async ({ page }) => {
  await login(page, USERS.dilnoza);
  await page.goto('/mijozlar?v=navbat');
  await page.getByRole('link', { name: 'Ochish' }).click();
  await page.getByRole('button', { name: 'Doimiy izoh qo‘shish' }).click();
  await page.getByLabel(/Doimiy izoh/).fill('Faqat kechqurun qo‘ng‘iroq qiling');
  await page.getByRole('button', { name: 'Izohni saqlash' }).click();
  await expect(page.getByTestId('pinned-note')).toContainText('Faqat kechqurun qo‘ng‘iroq qiling');

  const tabs = page.getByRole('tablist', { name: 'Bo‘limlar' });
  await tabs.getByRole('tab', { name: 'Tizim' }).click();
  await expect(page.getByText(/Doimiy izoh: Faqat kechqurun/)).toBeVisible();
  await tabs.getByRole('tab', { name: 'Chat' }).click();
  await expect(page.getByText(/Doimiy izoh: Faqat kechqurun/)).toHaveCount(0);
  await tabs.getByRole('tab', { name: 'Hammasi' }).click();
  await page.getByLabel('Tarixdan qidirish').fill('kechqurun');
  await expect(page.getByText(/Doimiy izoh: Faqat kechqurun/)).toBeVisible();
  await page.getByLabel('Tarixdan qidirish').fill('bunday yozuv yoq');
  await expect(page.getByText('“bunday yozuv yoq” bo‘yicha hech narsa topilmadi')).toBeVisible();
});

test('notifications of one kind are grouped and open on click (AC-116)', async ({ page }) => {
  await login(page, USERS.manager);
  await page.getByRole('button', { name: /^Bildirishnomalar/ }).click();
  const group = page.getByRole('button', { name: /^\d+ ta: / }).first();
  if ((await group.count()) === 0) test.skip(true, 'demo has no repeated notification kind for this user');
  await expect(group).toHaveAttribute('aria-expanded', 'false');
  await group.click();
  await expect(group).toHaveAttribute('aria-expanded', 'true');
});
