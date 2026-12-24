import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

// U34 (docs/loyiha.md 15): the home screen and the rating from the approved picture.

const stat = (page: Page, label: string) => page.locator(`[data-stat="${label}"]`);
const num = async (l: ReturnType<Page['locator']>) => Number((await l.innerText()).replace(/\D/g, ''));
const chart = (page: Page) => page.locator('[data-sales-chart]');

test('U34 operator: the numbers of the month agree with each other, with the pay and with the chart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  const placed = await num(stat(page, 'Chiqargan zakaz').locator('[data-value]'));
  const confirmed = await num(stat(page, 'Tasdiqlangan zakaz').locator('[data-value]'));
  expect(confirmed).toBeGreaterThan(0);
  expect(placed).toBeGreaterThanOrEqual(confirmed);
  await expect(stat(page, 'Chiqargan zakaz')).toContainText(/\d+ ta/);
  await expect(stat(page, 'Olgan lidlar')).toContainText(/bugun \d+ ta yangi/);

  const pay = page.getByRole('region', { name: 'Shu oy oyligim' });
  expect(await num(pay.locator('[data-pay-total]'))).toBe(
    Math.floor(confirmed / 10) + Math.floor(confirmed / 40_000_000) * 1_000_000,
  );
  await expect(pay).toContainText('1 mln fiksagacha qoldi');
  expect(await num(pay.locator('[data-goal] [data-value]'))).toBe(40_000_000 - (confirmed % 40_000_000));

  await expect(chart(page)).toHaveAttribute('data-sales-chart', 'month');
  expect(await num(page.locator('[data-chart-total]'))).toBe(placed);
  // The note under the pointer: the last day holds the whole month.
  await page.locator('[data-hit]').last().hover();
  const tip = page.locator('[data-tip]').last();
  await expect(tip).toBeVisible();
  expect(Number((await tip.locator('b').innerText()).replace(/\D/g, ''))).toBe(placed);

  await page.getByRole('button', { name: 'Yillik' }).click();
  await expect(chart(page)).toHaveAttribute('data-sales-chart', 'year');
  expect(await num(page.locator('[data-chart-total]'))).toBeGreaterThanOrEqual(placed);
  await expect(page.locator('[data-bar]').first()).toBeAttached();
  await page.getByRole('button', { name: 'Kunlik' }).click();
  await expect(page.getByRole('button', { name: 'Kunlik' })).toHaveAttribute('aria-pressed', 'true');
  expect(await num(page.locator('[data-chart-total]'))).toBeLessThanOrEqual(placed);
});

test('U34 operator: who to call and which orders are expected, with full phones and call buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  const calls = page.getByRole('region', { name: 'Telefon qilish kerak' });
  await expect(calls.getByRole('link', { name: 'Hammasi' })).toHaveAttribute('href', '/vazifalar?qongiroq=1');
  const rows = calls.locator('li');
  expect(await rows.count()).toBe(Math.min(30, await num(calls.locator('[data-count]'))));
  await expect(rows.first().locator('[data-phone]')).toHaveText(/^\+998 \d{2} \d{3} \d{2} \d{2}$/);
  await expect(rows.first().getByRole('link', { name: /qo‘ng‘iroq qilish$/ })).toHaveAttribute(
    'href',
    /^(sip|tel|callto):/,
  );
  // The first calls are on a small laptop screen without a scroll of the page.
  const second = (await rows.nth(1).boundingBox())!;
  expect(second.y + second.height).toBeLessThanOrEqual(768);

  const expected = page.getByRole('region', { name: 'Kutilayotgan zakazlar' });
  const n = await num(expected.locator('[data-count]'));
  expect(await num(stat(page, 'Kutilayotgan zakaz').locator('[data-value]'))).toBe(n);
  expect(await expected.locator('li').count()).toBe(Math.min(30, n));

  const name = await rows.first().getByRole('link').first().innerText();
  await rows.first().getByRole('link').first().click();
  await expect(page).toHaveURL(/\/lid\/.+from=vazifalar/);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
});

test('U34 rating: my room, rooms against each other, today and the month', async ({ page }) => {
  await login(page);
  await page.getByRole('link', { name: 'Reyting', exact: true }).click();
  await expect(stat(page, 'Mening xonam')).toContainText('1-xona');
  await expect(stat(page, 'Mening xonam')).toContainText('ROP Bobur Aliyev');
  await expect(stat(page, 'Xonada o‘rnim')).toContainText(/\d-o‘rin/);
  await page.getByRole('link', { name: 'Xonalar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Xonalar reytingi' })).toBeVisible();
  const mine = page.getByRole('table', { name: 'Xonalar reytingi' }).locator('[aria-current="true"]');
  await expect(mine).toContainText('Sizning xonangiz, ROP Bobur Aliyev');
  expect(await num(stat(page, 'Xona zakazlari').locator('[data-value]'))).toBe(
    await num(mine.locator('[role="cell"]').nth(2)),
  );
  // The choice of the room view stays when the period changes.
  await page.getByRole('link', { name: 'Bugun', exact: true }).click();
  await expect(page).toHaveURL(/kim=xonalar&davr=bugun/);
  await expect(page.getByRole('heading', { name: 'Xonalar reytingi' })).toBeVisible();
  await expect(page.getByText(/oylig/i)).toHaveCount(0);
});

for (const [user, title] of [
  ['rop', 'Xona rejasi'],
  ['admin', 'Hamma xonalar rejasi'],
] as const)
  test(`U34 ${user}: the plan of the operators stands in place of the pay`, async ({ page }) => {
    await login(page, user);
    await expect(page.getByRole('region', { name: title })).toBeVisible();
    await expect(page.getByText(/oylig/i)).toHaveCount(0);
    await expect(stat(page, 'Kelgan lidlar')).toBeVisible();
    await page.getByRole('link', { name: 'Reyting', exact: true }).click();
    await expect(
      page.getByRole('table', { name: 'Operatorlar reytingi' }).locator('[data-rank]').first(),
    ).toBeVisible();
  });

test('U34 phone: tabs, numbers, pay, chart, calls, expected orders — in this order, no sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page);
  const tops: number[] = [];
  for (const l of [
    page.getByRole('navigation', { name: 'Bosh ekran bo‘limlari' }),
    page.getByRole('region', { name: 'Shu oy', exact: true }),
    page.getByRole('region', { name: 'Shu oy oyligim' }),
    chart(page),
    page.getByRole('region', { name: 'Telefon qilish kerak' }),
    page.getByRole('region', { name: 'Kutilayotgan zakazlar' }),
  ])
    tops.push((await l.boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  await page.goto('/?tab=reyting');
  expect(await wide()).toBeLessThanOrEqual(0);
});
