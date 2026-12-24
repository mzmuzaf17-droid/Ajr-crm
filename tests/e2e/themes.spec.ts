import type { Page } from '@playwright/test';
import { expect, login, orderWindow, stageNow, test } from './helpers';

/** U30: three looks for the whole CRM — "Muz" (light), "Asal" (yellow and black), "Tun" (dark). */

const NAMES = ['Muz', 'Asal', 'Tun', 'Avto'];

/** U33: the looks are in the operator menu at the bottom of the side panel. */
const settings = (page: Page) => page.getByRole('button', { name: /sozlamalar$/ });
const menu = (page: Page) => page.getByRole('menu', { name: 'Operator sozlamalari' });

test('U30 the look is picked by name in the operator menu and stays on every page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  const html = page.locator('html');
  const look = (name: string) => menu(page).getByRole('menuitemradio', { name });
  await expect(html).toHaveClass(/light/);

  await settings(page).click();
  await expect(menu(page).getByRole('menuitemradio')).toHaveText(NAMES);
  await expect(look('Avto')).toHaveAttribute('aria-checked', 'true');

  // The menu stays open: the looks are tried one after another.
  await look('Asal').click();
  await expect(html).toHaveClass(/asal/);
  await expect(look('Asal')).toHaveAttribute('aria-checked', 'true');

  await page.goto('/lidlar');
  await expect(html).toHaveClass(/asal/);
  await settings(page).click();
  await look('Tun').click();
  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await expect(html).not.toHaveClass(/asal/);
  expect(errors).toEqual([]);
});

test('U30 the look is picked from the keyboard', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  await settings(page).focus();
  await page.keyboard.press('Enter');
  await expect(menu(page).getByRole('menuitem', { name: 'Mening profilim' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(menu(page).getByRole('menuitemradio', { name: 'Muz' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/asal/);
  await page.keyboard.press('End');
  await expect(menu(page).getByRole('menuitem', { name: 'Chiqish' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(settings(page)).toBeFocused();
});

test('U30 the look chosen in the profile reaches the customer card and its order window', async ({ page }) => {
  await login(page);
  const group = page.getByRole('group', { name: 'Rang' });
  const paper = (l: ReturnType<typeof page.locator>) => l.evaluate((el) => getComputedStyle(el).backgroundColor);
  const seen = new Set<string>();
  for (const [name, cls] of [
    ['Muz', /light/],
    ['Asal', /asal/],
    ['Tun', /dark/],
  ] as const) {
    await page.goto('/profil');
    for (const n of NAMES) await expect(group.getByRole('button', { name: n })).toBeVisible();
    await group.getByRole('button', { name }).click();
    await expect(group.getByRole('button', { name })).toHaveAttribute('aria-pressed', 'true');
    await page.goto('/lidlar?view=list&etap=callback');
    await page.locator('a[href^="/lid/"]:visible').first().click();
    await expect(stageNow(page)).toBeVisible();
    await expect(page.locator('html')).toHaveClass(cls);
    const now = await paper(stageNow(page));
    await page.keyboard.press('b');
    await expect(orderWindow(page)).toBeVisible();
    seen.add(`${now} ${await paper(orderWindow(page).locator('> div').first())}`);
    await page.keyboard.press('Escape');
  }
  expect([...seen], 'every look paints the card in its own way').toHaveLength(3);
});

for (const theme of ['light', 'asal', 'dark']) {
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
    const panels = await page
      .locator('main .shadow-card, main [data-panel]')
      .evaluateAll((els) =>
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
