// B1.5 "Buyurtmalar" (docs/loyiha.md 17): every order and how it went, this month first; the card on the home screen.
import type { Page } from '@playwright/test';
import { cardTab, expect, login, newLeadCard, placeOrder, step, test } from './helpers';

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

test('B1.5 home: "Zakazlar qayerda" agrees with the page and opens its tabs; own days are chosen on it', async ({
  page,
}) => {
  await login(page);
  const block = page.getByRole('region', { name: 'Zakazlar qayerda' });
  const all = await num(block.locator('[data-stat="Hamma zakazlar"] [data-value]'));
  const won = await num(block.locator('[data-stat="Uspeshka"] [data-value]'));
  const lost = await num(block.locator('[data-stat="Atkaz"] [data-value]'));
  const way = await num(block.locator('[data-stat="Yo‘lda"] [data-value]'));
  expect(all).toBeGreaterThan(0);
  expect(won + lost + way).toBe(all);
  await block.locator('[data-stat="Atkaz"]').click();
  await expect(page).toHaveURL(/\/buyurtmalar\?bolim=atkaz/);
  expect(await num(tabs(page).filter({ hasText: 'Atkaz' }))).toBe(lost);

  // Own days: the button says them, "Shu oy" brings the month back.
  await page.goto('/');
  await block.getByRole('button', { name: /^Kunlarni tanlash: Shu oy$/ }).click();
  const days = page.getByRole('region', { name: 'Kunlarni tanlash' });
  await expect(days).toContainText(/Jami\s*[\d\s]+so‘m/);
  await expect(days.getByRole('button', { name: /^Sanadan/ })).toBeVisible();
  await days.getByRole('button', { name: /^Sanagacha/ }).click();
  await page.keyboard.press('Escape');
  await expect(days).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(days).toHaveCount(0);
  await page.goto('/?dan=2026-01-01&gacha=2026-01-02');
  await expect(block.getByRole('button', { name: 'Kunlarni tanlash: 1–2-yan' })).toBeVisible();
  expect(await num(block.locator('[data-stat="Hamma zakazlar"] [data-value]'))).toBeLessThanOrEqual(all);
  await block.getByRole('button', { name: /^Kunlarni tanlash/ }).click();
  await days.getByRole('link', { name: 'Shu oy' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(block.getByRole('button', { name: 'Kunlarni tanlash: Shu oy' })).toBeVisible();
  expect(await num(block.locator('[data-stat="Hamma zakazlar"] [data-value]'))).toBe(all);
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

test('B1.5: an order cancelled before the ROP confirmed it says "Bekor qilindi", not that it waits', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const name = 'E2E Bekor Mijoz';
  await login(page);
  await newLeadCard(page, name, '97 555 77 41', 'AJR Sedana Kids');
  const card = page.url();
  await step(page, 'Zakaz').click();
  await placeOrder(page, { qty: 2, total: '390000', address: 'Toshkent' });

  await login(page, 'rop');
  await page.goto(card);
  await cardTab(page, 'Zakazlar').click();
  await page.getByRole('button', { name: 'Zakazni bekor qilish' }).click();
  await page.getByRole('button', { name: 'Ha, bekor qilish' }).click();
  await expect(page.getByText('Zakaz bekor qilindi').first()).toBeVisible();

  await page.goto('/buyurtmalar?bolim=atkaz');
  const row = page.locator('details[data-order]').filter({ hasText: name });
  await row.locator('summary').click();
  const way = row.getByRole('list', { name: 'Zakaz yo‘li' });
  await expect(way).toContainText('Bekor qilindi');
  await expect(way).not.toContainText('kutilmoqda');
  for (const width of [1366, 1920]) {
    await page.setViewportSize({ width, height: width === 1366 ? 768 : 1080 });
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
});
