// B1.5 "Buyurtmalar" (docs/loyiha.md 17): every order and how it went, this month first; the strip on the home screen.
import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

const num = async (l: ReturnType<Page['locator']>) => Number((await l.innerText()).replace(/\D/g, ''));
const tabs = (page: Page) => page.getByRole('navigation', { name: 'Holat bo‘yicha' }).getByRole('link');

test('B1.5 operator: the month of orders, the tabs add up, an order opens its way', async ({ page }) => {
  await login(page);
  await page.getByRole('navigation', { name: 'Asosiy menyu' }).getByRole('link', { name: 'Buyurtmalar' }).click();
  await expect(page).toHaveURL(/\/buyurtmalar$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Buyurtmalar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Shu oy', exact: true })).toHaveAttribute('aria-current', 'page');

  const counts: number[] = [];
  for (const t of await tabs(page).all()) counts.push(await num(t));
  const [all, ...rest] = counts;
  expect(all).toBeGreaterThan(0);
  expect(rest.reduce((a, b) => a + b, 0)).toBe(all);
  await expect(page.locator('[data-orders-summary] > div').first()).toContainText(/Jami zakaz\s*[\d\s]+ ta/);

  const first = page.locator('details[data-order]').first();
  await first.locator('summary').click();
  await expect(first.getByRole('list', { name: 'Zakaz yo‘li' })).toContainText('Zakaz urildi');
  await expect(first.getByRole('link', { name: 'Mijoz kartasini ochish' })).toHaveAttribute('href', /^\/lid\//);

  // A tab shows only its orders; the operator has no operator filter.
  await page.getByRole('link', { name: /^Uspeshka/ }).click();
  await expect(page).toHaveURL(/bolim=uspeshka/);
  for (const s of await page.locator('[data-order-step]').all())
    await expect(s).toHaveAttribute('data-order-step', 'won');
  await expect(page.getByRole('combobox', { name: 'Operator' })).toHaveCount(0);

  // Other days: the dates stay in the address.
  await page.getByRole('link', { name: '7 kun', exact: true }).click();
  await expect(page).toHaveURL(/davr=hafta/);
  await expect(page).toHaveURL(/bolim=uspeshka/);
});

test('B1.5 home: the "Buyurtmalar" strip agrees with the page and opens its tabs', async ({ page }) => {
  await login(page);
  const strip = page.locator('[data-orders-block]');
  await expect(strip.getByRole('heading', { name: /Buyurtmalar/ })).toContainText('shu oy');
  const all = await num(strip.locator('[data-stat="Hamma zakazlar"] [data-value]'));
  const won = await num(strip.locator('[data-stat="Uspeshka"] [data-value]'));
  const lost = await num(strip.locator('[data-stat="Atkaz"] [data-value]'));
  const way = await num(strip.locator('[data-stat="Jarayonda (yo‘lda)"] [data-value]'));
  expect(all).toBeGreaterThan(0);
  expect(won + lost + way).toBe(all);
  await strip.locator('[data-stat="Atkaz"]').click();
  await expect(page).toHaveURL(/\/buyurtmalar\?bolim=atkaz/);
  expect(await num(tabs(page).filter({ hasText: 'Atkaz' }))).toBe(lost);
});

test('B1.5 ROP: the room’s orders with an operator filter; on a phone nothing goes sideways', async ({ page }) => {
  await login(page, 'rop');
  await page.goto('/buyurtmalar');
  await expect(page.getByRole('combobox', { name: 'Operator' })).toBeVisible();
  await page.setViewportSize({ width: 375, height: 800 });
  await page.reload();
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(wide).toBeLessThanOrEqual(0);
});
