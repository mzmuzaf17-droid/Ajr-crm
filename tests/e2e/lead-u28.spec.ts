import type { Page } from '@playwright/test';
import { clientPane, expect, login, stageNow, talk, test } from './helpers';

/** docs/loyiha.md, "UX tuzatish 6 (2026-12-23)": U28 lead board, list and card look. */

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('U28 board: late and today are told apart by an icon, not only by colour', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar');
  const chips = page.locator('[data-kanban-board] [data-due]');
  await expect(chips.first()).toBeVisible();
  const seen = await chips.evaluateAll((els) =>
    els.map((el) => ({ tone: el.getAttribute('data-due')!, icon: el.querySelector('svg')?.innerHTML ?? '' })),
  );
  const icons = (tone: string) => [...new Set(seen.filter((c) => c.tone === tone).map((c) => c.icon))];
  expect(icons('overdue')).toHaveLength(1);
  expect(icons('overdue')[0]).not.toBe('');
  // Late at night no call may be left for today; then only the late icon is checked.
  if (icons('today').length) {
    expect(icons('today')).toHaveLength(1);
    expect(icons('today')[0]).not.toBe('');
    expect(icons('today')[0]).not.toBe(icons('overdue')[0]);
  }
  expect(icons('later')).toEqual(['']);
});

test('U28 board: ROP and admin still read the whole operator name next to the time', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'admin');
  await page.goto('/lidlar');
  const owners = page.locator('[data-kanban-board] [data-lead]:has([data-due]) [data-owner] > span:last-child');
  await expect(owners.first()).toBeVisible();
  const cut = await owners.evaluateAll((els) =>
    els.filter((el) => el.scrollWidth > el.clientWidth).map((el) => el.closest('[data-lead]')!.textContent),
  );
  expect(cut).toEqual([]);
});

test('U28 list: call and copy from the row, without opening the card', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=no_answer');
  const row = page.locator('tbody tr').first();
  const call = row.getByRole('link', { name: /qo‘ng‘iroq qilish/ });
  await page.mouse.move(5, 5);
  await expect(call).toBeHidden();
  const before = (await row.boundingBox())!;
  await row.hover();
  await expect(call).toHaveAttribute('href', /\+998\d{9}/);
  await row.getByRole('button', { name: /raqamini nusxalash/ }).click();
  await expect(row.getByRole('button', { name: 'Nusxalandi' })).toBeVisible();
  await expect(page).toHaveURL(/view=list/);
  // The row does not jump when the buttons appear.
  expect((await row.boundingBox())!.height).toBe(before.height);
  // Keyboard: the buttons come after the name.
  await page.mouse.move(5, 5);
  await row.getByRole('link').first().focus();
  await page.keyboard.press('Tab');
  await expect(call).toBeFocused();
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
  // The buttons do not push the table wider than the screen, on a small laptop either.
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect
    .poll(() => page.getByRole('table').evaluate((el) => el.parentElement!.scrollWidth - el.parentElement!.clientWidth))
    .toBeLessThanOrEqual(0);
});

test('U28 list: on a phone every row shows the stage, the phone and the next call', async ({ page }) => {
  await login(page);
  for (const width of [320, 375, 768]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/lidlar?view=list&etap=no_answer');
    await expect(page.getByRole('table')).toHaveCount(0);
    const rows = page.getByRole('list', { name: 'Lidlar ro‘yxati' }).getByRole('listitem');
    await expect(rows.first()).toBeVisible();
    const first = rows.first();
    await expect(first).toContainText('Ko‘tarmadi');
    await expect(first).toContainText(/\+998 \d\d \d{3} \d\d \d\d/);
    await expect(first.locator('[data-due]')).toBeVisible();
    for (const target of [
      first.getByRole('link', { name: /qo‘ng‘iroq qilish/ }),
      first.getByRole('button', { name: /raqamini nusxalash/ }),
    ]) {
      const b = (await target.boundingBox())!;
      expect(b.width).toBeGreaterThanOrEqual(44);
      expect(b.height).toBeGreaterThanOrEqual(44);
    }
    expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
    const cut = await rows.evaluateAll((els) =>
      els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent),
    );
    expect(cut, `cut at ${width}px`).toEqual([]);
    // An even rhythm: on a normal phone every row keeps the same three lines.
    if (width === 375) {
      const heights = await rows.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)));
      expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(6);
    }
  }
  const name = page
    .getByRole('list', { name: 'Lidlar ro‘yxati' })
    .getByRole('listitem')
    .first()
    .getByRole('link')
    .first();
  const text = (await name.innerText()).trim();
  await name.click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.getByRole('heading', { name: text })).toBeVisible();
});

test('U28 list: rows can still be selected on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=no_answer&tanlash=1');
  const rows = page.getByRole('list', { name: 'Lidlar ro‘yxati' }).getByRole('listitem');
  await rows.first().getByRole('checkbox').check();
  await expect(page.getByText(/^1 ta/).first()).toBeVisible();
});

test('U28 card: a placed order is one press away, with its courier buttons', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=confirmed');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(stageNow(page)).toContainText('Zakaz');
  await clientPane(page).getByRole('button', { name: 'Zakazni ko‘rish' }).click();
  await expect(page.locator('[data-order="own"]')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Kuryerga berish' })).toBeInViewport({ ratio: 1 });

  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: 'Kuryerga berish' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Kuryerga berish' })).toBeInViewport({ ratio: 1 });
  expect(await noSideScroll(page)).toBeLessThanOrEqual(0);
});

test('U28 card: one left edge in the client pane, and the number is whole at every pane width', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=callback');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(stageNow(page)).toBeVisible();
  // Read in one go: the side menu may still be sliding away.
  const edges = await clientPane(page).evaluate((el) =>
    [el.querySelector('[href^="sip:"], [href^="tel:"], [href^="callto:"]')!, ...Array.from(el.querySelectorAll('h2'))]
      .filter((e) => (e as HTMLElement).offsetParent)
      .map((e) => Math.round(e.getBoundingClientRect().x)),
  );
  expect(edges.length).toBeGreaterThanOrEqual(3);
  expect(new Set(edges).size, edges.join(' ')).toBe(1);

  const split = page.getByRole('separator', { name: 'Panel kengligi' });
  for (const width of [1366, 1024]) {
    await page.setViewportSize({ width, height: 768 });
    for (const key of ['Home', 'End'] as const) {
      await split.focus();
      await page.keyboard.press(key);
      const cut = () => page.locator('[data-phone]').evaluate((el) => el.scrollWidth - el.clientWidth);
      await expect.poll(cut, { message: `phone at ${width}px, ${key}` }).toBeLessThanOrEqual(0);
    }
  }
});

test('U28 card: every stage change stands next to its day, with who made it and when', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page);
  await page.goto('/lidlar?view=list&etap=callback');
  await page.locator('tbody tr').first().getByRole('link').first().click();
  await expect(
    talk(page)
      .getByText(/ → Qayta aloqa, .+\d{2}:\d{2}/)
      .last(),
  ).toBeVisible();
});
