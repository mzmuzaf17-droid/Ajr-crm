import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 2 (2026-12-18)": U19–U22. */

const luminance = (rgb: string) => {
  const [r, g, b] = rgb
    .match(/\d+(\.\d+)?/g)!
    .slice(0, 3)
    .map(Number) as [number, number, number];
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};

async function tashkentDay(page: Page, plusDays = 0) {
  return page.evaluate((n) => {
    const d = new Date(Date.now() + n * 86_400_000);
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(d);
  }, plusDays);
}

test('U19 dashboard: no hydration error, dark in the dark theme, vykup label', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1366, height: 768 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  await page.reload();
  await expect(page.locator('[data-dashboard-trend]')).toBeVisible();
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);

  const panel = page.locator('.ajr-dashboard-panel').first();
  const bg = await panel.evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(luminance(bg)).toBeLessThan(0.1);
  const text = await panel.evaluate((el) => getComputedStyle(el).color);
  expect(luminance(text)).toBeGreaterThan(0.5);

  await expect(page.locator('[data-monthly-value="Vykup (summa bo‘yicha)"]')).toBeVisible();
  await expect(page.getByText('Buyurtma konversiyasi')).toHaveCount(0);

  // The light theme keeps the reviewed look: a light panel.
  await page.emulateMedia({ colorScheme: 'light' });
  await expect
    .poll(async () => luminance(await panel.evaluate((el) => getComputedStyle(el).backgroundColor)))
    .toBeGreaterThan(0.8);
});

test('U19 dashboard: no sideways scroll on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page);
  await expect(page.locator('[data-dashboard-trend]')).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('U21 call-back time: Uzbek calendar and 24-hour time instead of the browser fields', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Sana maydoni');
  await dialog.getByLabel('Telefon').fill('97 555 94 01');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Sana maydoni' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /Qayta aloqa/ }).click();
  await expect(page.locator('input[type="date"], input[type="time"]')).toHaveCount(0);

  // The calendar: Monday first, opens on the chosen day, arrows move, Enter picks; Esc closes only the calendar.
  const dateField = page.getByRole('button', { name: /^Sana: / });
  await dateField.click();
  const cal = page.getByRole('dialog', { name: 'Sana tanlash' });
  await expect(cal).toBeVisible();
  await expect(cal.getByRole('columnheader')).toHaveText(['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya']);
  await page.keyboard.press('Escape');
  await expect(cal).toBeHidden();
  await expect(dateField).toBeFocused();
  await expect(page.getByRole('button', { name: 'Saqlash', exact: true }).first()).toBeVisible();

  const today = await tashkentDay(page);
  const inTwoDays = await tashkentDay(page, 2);
  await dateField.click();
  await cal.getByRole('button', { name: 'Bugun' }).click();
  await expect(dateField).toHaveAttribute('data-value', today);
  await dateField.click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(dateField).toHaveAttribute('data-value', inTwoDays);
  // Shown in Uzbek: "20-dek, yakshanba".
  await expect(dateField).toHaveText(/^\d{1,2}-(yan|fev|mar|apr|may|iyun|iyul|avg|sen|okt|noy|dek), [a-z]+$/);

  // 24-hour time: typed "1430" becomes 14:30; a wrong time says how to write it.
  const timeField = page.getByRole('combobox', { name: 'Vaqt' });
  await timeField.fill('25:00');
  await timeField.blur();
  await expect(page.getByText('Vaqtni 24 soatda yozing, masalan 14:30')).toBeVisible();
  await timeField.fill('1430');
  await timeField.blur();
  await expect(timeField).toHaveValue('14:30');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Qayta aloqa');
  const line = page.getByRole('region', { name: 'Vazifalar' }).locator('[data-task]').first();
  await expect(line.locator('time')).toContainText('14:30');
});

test('U21 Analitika: period dates use the Uzbek field and still filter', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'rop');
  await page.goto('/analitika');
  await expect(page.locator('input[type="date"]')).toHaveCount(0);
  const from = page.getByRole('button', { name: /^Sanadan: / });
  await expect(from).toHaveText(/^\d{1,2}-[a-z]+, [a-z]+$/);
  await from.click();
  await page.getByRole('dialog', { name: 'Sana tanlash' }).getByRole('button', { name: 'Bugun' }).click();
  await page.getByRole('button', { name: 'Ko‘rsatish' }).click();
  await expect(page).toHaveURL(new RegExp(`dan=${await tashkentDay(page)}`));
});
