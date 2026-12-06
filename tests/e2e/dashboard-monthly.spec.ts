import { expect, login, test } from './helpers';

test('Dashboard totals reconcile and a call shortcut opens the same task in Vazifalar', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  const get = async (label: string) => {
    const value = await page.locator(`[data-monthly-value="${label}"]`).innerText();
    return +value.replace(/[^0-9.]/g, '');
  };
  const orders = await get('Oylik jami buyurtmalar');
  const kept = await get('Mijoz olib qolgan');
  expect(orders).toBeGreaterThan(0);
  expect(kept).toBeLessThanOrEqual(orders);
  expect(await get('Buyurtma konversiyasi')).toBe(Math.round((1000 * kept) / orders) / 10);
  const barSum = await page
    .locator('[data-order-count]')
    .evaluateAll((bars) => bars.reduce((sum, bar) => sum + Number(bar.getAttribute('data-order-count')), 0));
  expect(barSum).toBe(orders);
  await expect(page.getByRole('heading', { name: 'Yangi lidlardan sotuv' })).toBeVisible();

  const queue = page.getByRole('region', { name: 'Qo‘ng‘iroq vazifalari' });
  const shortcut = queue.locator('a[href*="#vazifa-"]').first();
  const href = (await shortcut.getAttribute('href'))!;
  await shortcut.click();
  await expect(page).toHaveURL(/\/vazifalar\?qongiroq=1#vazifa-/);
  const task = page.locator(href.slice(href.indexOf('#')));
  await expect(task).toBeVisible();
  await expect(page.getByRole('link', { name: 'Qo‘ng‘iroqlar', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Hammasi', exact: true }).click();
  await expect(page).toHaveURL(/\/vazifalar$/);
});
