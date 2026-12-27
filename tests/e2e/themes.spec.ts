import type { Page } from '@playwright/test';
import { expect, login, orderWindow, stageNow, test } from './helpers';

/** U41: two looks, day and night, and one switch in the top row (U30 had three in the operator menu). */
const nightSwitch = (page: Page) => page.getByRole('switch', { name: 'Tungi ko‘rinish' });
const html = (page: Page) => page.locator('html');

test('U41 the look: the computer decides first, the switch of the top row after it, on every page', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  await expect(html(page)).toHaveClass(/dark/);
  await expect(nightSwitch(page)).toBeChecked();
  await nightSwitch(page).click();
  await expect(html(page)).toHaveClass(/light/);
  await page.goto('/lidlar');
  await expect(html(page)).toHaveClass(/light/);
  await nightSwitch(page).focus();
  await page.keyboard.press('Space');
  await expect(html(page)).toHaveClass(/dark/);
  await page.reload();
  await expect(html(page)).toHaveClass(/dark/);
  // Not in the operator menu or the profile any more.
  await page.goto('/profil');
  await page.getByRole('button', { name: /sozlamalar$/ }).click();
  await expect(page.getByRole('menuitem')).toHaveCount(3);
  await expect(nightSwitch(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('U41 a browser that remembers the removed look "asal" gets the day look and can switch', async ({ page }) => {
  await login(page);
  await page.evaluate(() => localStorage.setItem('theme', 'asal'));
  await page.reload();
  const paper = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--card').trim());
  expect(await paper()).toMatch(/^#fff(fff)?$/);
  await expect(nightSwitch(page)).not.toBeChecked();
  await nightSwitch(page).click();
  await expect.poll(paper).toBe('#1f2e40');
});

test('U41 without the top row: the switch is in "Yana" on a phone and in the menu of the logistics', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 375, height: 800 });
  await login(page);
  await page.getByRole('button', { name: /^Yana/ }).click();
  await nightSwitch(page).click();
  await expect(html(page)).toHaveClass(/dark/);
  await page.setViewportSize({ width: 1366, height: 768 });
  await login(page, 'logistika');
  await page.getByRole('button', { name: /sozlamalar$/ }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Tungi ko‘rinish' }).click();
  await expect(html(page)).toHaveClass(/light/);
});

test('the look reaches the customer card and its order window', async ({ page }) => {
  await login(page);
  const paper = (l: ReturnType<typeof page.locator>) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  const seen = new Set<string>();
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => localStorage.setItem('theme', t), theme);
    await page.goto('/lidlar?view=list&etap=callback');
    await page.locator('a[href^="/lid/"]:visible').first().click();
    await expect(stageNow(page)).toBeVisible();
    await expect(html(page)).toHaveClass(new RegExp(theme));
    const now = await paper(stageNow(page));
    await page.keyboard.press('b');
    await expect(orderWindow(page)).toBeVisible();
    seen.add(`${now} ${await paper(orderWindow(page).locator('> div').first())}`);
    await page.keyboard.press('Escape');
  }
  expect([...seen], 'every look paints the card in its own way').toHaveLength(2);
});

for (const theme of ['light', 'dark']) {
  test(`U30 no sideways scroll on a phone, the card included (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await login(page);
    await page.evaluate((t) => localStorage.setItem('theme', t), theme);
    const lead = await page
      .goto('/lidlar?view=list')
      .then(() => page.locator('a[href^="/lid/"]').first().getAttribute('href'));
    for (const path of ['/', '/lidlar', '/vazifalar', '/profil', lead!]) {
      await page.goto(path);
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(over, path).toBeLessThanOrEqual(0);
    }
  });
}

test('U30 one shape everywhere: soft panels, round buttons, a floating menu, no empty strip at the edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  const side = page.getByRole('complementary', { name: 'Yon panel' });
  for (const path of ['/', '/vazifalar', '/analitika', '/profil', '/lidlar', '/lidlar?view=list']) {
    await page.goto(path);
    await expect(page.locator('main h1, header h1').first()).toBeVisible();
    // The menu is a panel of its own with air around it, and the current page is a filled button in it.
    const box = (await side.boundingBox())!;
    expect(box.x, path).toBeGreaterThanOrEqual(8);
    expect(box.y, path).toBeGreaterThanOrEqual(8);
    // The main button is round, panels are soft and have no hard line in the light looks.
    const add = page.getByRole('button', { name: 'Yangi lid' }).first();
    expect(await add.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius)), path).toBeGreaterThan(18);
    const panels = await page.locator('main .shadow-card, main [data-panel]').evaluateAll((els) =>
      els.map((el) => {
        const s = getComputedStyle(el);
        // A panel without a border has no line at all; its computed colour is just the text colour.
        const line = s.borderTopWidth === '0px' ? 'rgba(0, 0, 0, 0)' : s.borderTopColor;
        return [parseFloat(s.borderTopLeftRadius), line] as const;
      }),
    );
    for (const [radius, line] of panels) {
      expect(radius, path).toBeGreaterThanOrEqual(14);
      expect(line, path).toBe('rgba(0, 0, 0, 0)');
    }
  }
  expect(await page.evaluate(() => document.fonts.check('600 14px "Onest Variable"', 'Lidlar o‘'))).toBe(true);
  // The board fills the window: no strip is kept for a page scroll bar that never comes.
  await page.goto('/lidlar');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe('auto');
});

test('U30 the page does not jump sideways when a dialog opens', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 600 });
  await login(page);
  await page.goto('/analitika');
  const h1 = page.getByRole('heading', { level: 1 });
  const x = (await h1.boundingBox())!.x;
  await page.getByRole('button', { name: 'Yangi lid' }).first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect((await h1.boundingBox())!.x).toBe(x);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await h1.boundingBox())!.x).toBe(x);
});

test('U44 the board: no hand over a card but a light behind it, and a late call is red', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar');
  const look = (el: Element) => {
    const s = getComputedStyle(el);
    return { cursor: s.cursor, shadow: s.boxShadow, paper: s.backgroundColor, up: s.translate };
  };
  const late = page.locator('[data-lead][data-late-card]').first();
  const calm = page.locator('[data-lead]:not([data-late-card]):has([data-due="today"], [data-due="later"])').first();
  await expect(late.locator('[data-due]')).toHaveAttribute('data-due', 'overdue');
  const rest = await calm.evaluate(look);
  expect((await late.evaluate(look)).paper).not.toBe(rest.paper);
  await calm.hover();
  await expect.poll(async () => (await calm.evaluate(look)).up).toBe('0px -2px');
  const lit = await calm.evaluate(look);
  expect(lit.shadow).not.toBe(rest.shadow);
  expect(lit.cursor).toBe('default');
  expect(await calm.getByRole('button', { name: /kartani ochish/ }).evaluate(look)).toMatchObject({
    cursor: 'default',
  });
  // An order or a closed lead is never red this way.
  await expect(page.locator('[data-stage="confirmed"] [data-late-card]')).toHaveCount(0);
});
