import type { Page } from '@playwright/test';
import { expect, login, test } from './helpers';

// U39 and U34 (docs/loyiha.md 15): the home screen and the rating from the approved pictures.

const stat = (page: Page, label: string) => page.locator(`[data-stat="${label}"]`);
const num = async (l: ReturnType<Page['locator']>) => Number((await l.innerText()).replace(/\D/g, ''));
const chart = (page: Page) => page.locator('[data-sales-chart]');

test('U39 operator: the numbers of the month agree with each other, with the pay and with the chart', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  const month = page.getByRole('region', { name: 'Shu oy', exact: true });
  expect(await month.locator('[data-stat]').evaluateAll((l) => l.map((e) => e.getAttribute('data-stat')))).toEqual([
    'Shu oy oyligim',
    'Olgan lidlaringiz',
    'Olishga yaqin mijozlar',
    'Yozgan zakazlaringiz',
    'ROP tasdiqlagani',
  ]);
  const placed = await num(stat(page, 'Yozgan zakazlaringiz').locator('[data-value]'));
  const confirmed = await num(stat(page, 'ROP tasdiqlagani').locator('[data-value]'));
  expect(confirmed).toBeGreaterThan(0);
  expect(placed).toBeGreaterThanOrEqual(confirmed);
  await expect(stat(page, 'Yozgan zakazlaringiz')).toContainText(/bugun \d+ ta/);
  await expect(stat(page, 'Olgan lidlaringiz')).toContainText(/bugun \d+ ta/);
  const sum = Number((await stat(page, 'ROP tasdiqlagani').innerText()).replace(/\s/g, '').match(/(\d+)so‘m/)![1]);

  // The pay opens under its card and closes with Esc.
  const pay = stat(page, 'Shu oy oyligim');
  expect(await num(pay.locator('[data-value]').first())).toBe(
    Math.floor(sum / 10) + Math.floor(sum / 40_000_000) * 1_000_000,
  );
  const more = page.getByRole('region', { name: 'Shu oy oyligim' });
  await expect(more).toHaveCount(0);
  await pay.getByRole('button').click();
  await expect(more).toContainText('1 mln fiksagacha qoldi');
  expect(await num(more.locator('[data-goal] [data-value]'))).toBe(40_000_000 - (sum % 40_000_000));
  await page.keyboard.press('Escape');
  await expect(more).toHaveCount(0);
  await expect(pay.getByRole('button')).toBeFocused();

  await expect(chart(page)).toHaveAttribute('data-sales-chart', 'month');
  const total = await num(page.locator('[data-chart-total]'));
  expect(total).toBeGreaterThanOrEqual(sum);
  // Every day stands for itself: the days add up to the month, the last one is only today.
  const notes = await page
    .locator('[data-tip] b')
    .evaluateAll((l) => l.map((e) => Number(e.textContent!.replace(/\D/g, ''))));
  expect(notes.reduce((x, y) => x + y, 0)).toBe(total);
  await page.locator('[data-hit]').last().hover();
  const tip = page.locator('[data-tip]').last();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Bugun');
  const today = await num(tip.locator('b'));

  await page.getByRole('button', { name: 'Yillik' }).click();
  await expect(chart(page)).toHaveAttribute('data-sales-chart', 'year');
  expect(await num(page.locator('[data-chart-total]'))).toBeGreaterThanOrEqual(total);
  await expect(page.locator('[data-bar]').first()).toBeAttached();
  await page.getByRole('button', { name: 'Kunlik' }).click();
  await expect(page.getByRole('button', { name: 'Kunlik' })).toHaveAttribute('aria-pressed', 'true');
  expect(await num(page.locator('[data-chart-total]'))).toBe(today);
});

test('U39 the top leaves with the page, its buttons stay in the corner and still work', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await login(page);
  const search = page.getByRole('button', { name: /Kimni qidiramiz/ });
  await expect(search).toContainText('Salom, Dilnoza.');
  const island = page.locator('[data-island]');
  await expect(island).toHaveCount(0);
  await page.mouse.wheel(0, 400);
  await expect(island).toBeVisible();
  await expect(search).not.toBeInViewport();
  expect((await island.boundingBox())!.width).toBeLessThan(160);
  await island.getByRole('button', { name: 'Qidiruv' }).click();
  const finder = page.getByRole('dialog', { name: 'Lid qidirish' });
  await expect(finder).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(finder).toBeHidden();
  await island.getByRole('button', { name: 'Yangi lid qo‘shish' }).click();
  await expect(page.getByRole('dialog', { name: 'Yangi lid' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.wheel(0, -800);
  await expect(island).toHaveCount(0);
  await search.click();
  await expect(finder).toBeVisible();
});

test('U39 operator: who to call and which orders are expected, with full phones and call buttons', async ({ page }) => {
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
  expect(await num(stat(page, 'Olishga yaqin mijozlar').locator('[data-value]'))).toBe(n);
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

for (const [user, title, leads] of [
  ['rop', 'Xona rejasi', 'Xona olgan lidlar'],
  ['admin', 'Hamma xonalar rejasi', 'Kelgan lidlar'],
] as const)
  test(`U39 ${user}: the plan of the operators stands in place of the pay`, async ({ page }) => {
    await login(page, user);
    await expect(stat(page, title).locator('[data-value]').first()).toHaveText(/^\d+%$/);
    await stat(page, title).getByRole('button').click();
    const plan = page.getByRole('region', { name: title });
    await expect(plan).toContainText('Bugun kerak');
    await expect(plan.getByRole('link', { name: 'Boshqarish' })).toHaveAttribute('href', '/xona');
    await expect(page.getByText(/oylig/i)).toHaveCount(0);
    await expect(stat(page, leads)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Excel eksport' })).toBeVisible();
    await page.getByRole('link', { name: 'Reyting', exact: true }).click();
    await expect(
      page.getByRole('table', { name: 'Operatorlar reytingi' }).locator('[data-rank]').first(),
    ).toBeVisible();
  });

test('U39 phone: tabs, numbers, chart, orders, calls, expected orders — in this order, no sideways scroll', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page);
  const tops: number[] = [];
  for (const l of [
    page.getByRole('navigation', { name: 'Bosh ekran bo‘limlari' }),
    page.getByRole('region', { name: 'Shu oy', exact: true }),
    chart(page),
    page.getByRole('region', { name: 'Zakazlar qayerda' }),
    page.getByRole('region', { name: 'Telefon qilish kerak' }),
    page.getByRole('region', { name: 'Kutilayotgan zakazlar' }),
  ])
    tops.push((await l.boundingBox())!.y);
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await wide()).toBeLessThanOrEqual(0);
  // Bigger sums make the notes of the chart wider: they still stay on the screen.
  await page.locator('[data-tip] b').evaluateAll((l) => l.forEach((b) => (b.textContent = '1 111 245 000 so‘m, 1 111 ta')));
  expect(await wide()).toBeLessThanOrEqual(0);
  // The list of messages opens from the corner too, inside the screen.
  await page.mouse.wheel(0, 900);
  await page
    .locator('[data-island]')
    .getByRole('button', { name: /^Xabarlar/ })
    .click();
  const list = (await page.getByRole('dialog', { name: 'Xabarlar' }).boundingBox())!;
  expect(list.x).toBeGreaterThanOrEqual(0);
  expect(list.x + list.width).toBeLessThanOrEqual(375);
  expect(list.y).toBeGreaterThanOrEqual(0);
  await page.goto('/?tab=reyting');
  expect(await wide()).toBeLessThanOrEqual(0);
});
