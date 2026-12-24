import { expect, login, settle, test } from './helpers';

const lanes = '[data-kanban-board] [data-lead]';

test('U35 a page under the mouse opens without the grey page', async ({ page }) => {
  // Whole pages the server has answered with. Not `requestfinished`: the browser may never report it for a page the
  // router has read to the end. "Lidlar" may also come by itself, before the mouse does.
  const arrived = new Set<string>();
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (r.ok() && url.searchParams.has('_rsc') && !r.request().headers()['next-router-prefetch'])
      arrived.add(url.pathname);
  });
  await login(page);
  await page.evaluate(() => {
    const w = window as unknown as { grey: number };
    w.grey = 0;
    new MutationObserver(() => {
      if (document.querySelector('[aria-label="Yuklanmoqda"]')) w.grey++;
    }).observe(document.body, { childList: true, subtree: true });
  });
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
  for (const [name, path] of [
    ['Lidlar', '/lidlar'],
    ['Analitika', '/analitika'],
  ] as const) {
    const link = menu.getByRole('link', { name });
    await link.hover();
    await expect.poll(() => arrived.has(path)).toBe(true);
    await page.waitForTimeout(500);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(path === '/lidlar' ? page.locator(lanes).first() : page.locator('main h1')).toBeVisible();
  }
  await expect(page.getByRole('heading', { name: 'Analitika' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { grey: number }).grey)).toBe(0);
});

test('U35 the board stands where it was left, and shows a change made on the card', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const lane = page.locator('[data-stage="callback"] [data-stage-list]');
  await lane.evaluate((el) => (el.scrollTop = 400));
  await expect.poll(() => lane.evaluate((el) => el.scrollTop)).toBe(400);
  const card = lane.locator('[data-lead]').nth(4);
  const id = (await card.getAttribute('data-lead'))!;
  await card.getByRole('button', { name: /kartani ochish/ }).click();
  await expect(page).toHaveURL(new RegExp(`/lid/${id}`));
  await settle(page);
  await page.getByLabel('Izoh', { exact: true }).fill('U35 yangi izoh');
  await page.getByLabel('Izoh', { exact: true }).press('Enter');
  await expect(page.getByLabel('Izoh', { exact: true })).toHaveValue('');
  await page.getByRole('link', { name: 'Lidlarga qaytish' }).click();
  await expect(page.locator(lanes).first()).toBeVisible();
  await expect(page.locator(`[data-lead="${id}"]`)).toContainText('U35 yangi izoh');
  expect(await lane.evaluate((el) => el.scrollTop)).toBe(400);
});

test('U35 after "Chiqish" nothing of the last person is left', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  await expect(page.locator(lanes).first()).toBeVisible();
  await page.getByRole('button', { name: /Dilnoza Karimova/ }).click();
  await page.getByRole('menuitem', { name: 'Chiqish' }).click();
  await expect(page).toHaveURL(/\/kirish$/);
  await page.getByLabel('Login').fill('operator2');
  await page.getByLabel('Parol').fill('demo12345');
  await page.getByRole('button', { name: 'Kirish' }).click();
  await expect(page.getByRole('heading', { name: 'Salom, Kamola' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Lidlar' }).click();
  await expect(page.locator(lanes).first()).toBeVisible();
  const mine = await page.locator(lanes).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.lead));
  await page.reload();
  expect(await page.locator(lanes).evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.lead))).toEqual(mine);
});

test('U35 old buyers on a phone: nothing overlaps, the number is whole', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.goto('/baza/xaridorlar');
  const list = page.getByRole('list', { name: 'Eski xaridorlar ro‘yxati' });
  await expect(list.getByRole('listitem').first()).toContainText(/\+998 \d\d \d{3} \d\d \d\d/);
  const search = (await page.getByLabel('Bazada qidirish').boundingBox())!;
  const all = (await page.getByRole('link', { name: 'Hammasi', exact: true }).boundingBox())!;
  expect(all.y).toBeGreaterThanOrEqual(search.y + search.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
