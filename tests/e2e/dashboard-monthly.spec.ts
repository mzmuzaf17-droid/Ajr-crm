import { expect, login, test } from './helpers';

test('Dashboard totals reconcile and a call shortcut opens the same task in Vazifalar', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  const get = async (label: string) => {
    const value = await page.locator(`[data-monthly-value="${label}"]`).innerText();
    return +value.replace(/[^0-9.]/g, '');
  };
  const orders = await get('Jami sotuv summasi');
  const kept = await get('Yetkazilgan sotuv summasi');
  expect(orders).toBeGreaterThan(0);
  expect(kept).toBeLessThanOrEqual(orders);
  expect(await get('Vykup (summa bo‘yicha)')).toBe(Math.round((1000 * kept) / orders) / 10);
  const sums = await page.locator('[data-day-placed]').evaluateAll((rows) =>
    rows.reduce(
      (acc, row) => ({
        placed: acc.placed + Number(row.getAttribute('data-day-placed')),
        kept: acc.kept + Number(row.getAttribute('data-day-kept')),
      }),
      { placed: 0, kept: 0 },
    ),
  );
  expect(sums).toEqual({ placed: orders, kept });
  expect(await get('Yangi lidlar')).toBeGreaterThan(0);
  const trend = page.locator('[data-dashboard-trend]');
  await expect(trend).toBeVisible();
  // On the first of the month the graph has a single marker, not a misleading trend line.
  if ((await page.locator('[data-day-placed]').count()) > 1) {
    const line = trend.locator('[data-trend-series="placed"]');
    await expect(line).toBeVisible();
    await expect(trend.locator('[data-trend-series="kept"]')).toBeVisible();
    await expect(line).toHaveCSS('animation-name', 'ajr-sales-draw');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect(line).toHaveCSS('animation-name', 'none');
  }
  await expect(page.getByRole('heading', { name: 'Yangi lidlardan sotuv' })).toBeVisible();

  const queue = page.getByRole('region', { name: 'Qo‘ng‘iroq vazifalari' });
  await expect(queue.getByRole('link', { name: 'Vazifalarga o‘tish' })).toHaveAttribute(
    'href',
    '/vazifalar?qongiroq=1',
  );
  const rows = queue.locator('a[href*="#vazifa-"]');
  expect(await rows.count()).toBeLessThanOrEqual(4);
  if ((await rows.count()) >= 3) {
    const third = (await rows.nth(2).boundingBox())!;
    expect(third.y + third.height).toBeLessThanOrEqual(768);
  }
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
