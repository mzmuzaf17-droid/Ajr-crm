import { expect, login, test } from './helpers';

/** U29: three looks for the whole CRM — "Muz" (light), "Asal" (yellow and black), "Tun" (dark). */

const NAMES = ['Muz', 'Asal', 'Tun', 'Avto'];

test('U29 the look is picked by name in the top bar and stays on every page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await login(page);
  const html = page.locator('html');
  const button = page.getByRole('button', { name: /^Rang/ });
  await expect(html).toHaveClass(/light/);

  await button.click();
  const menu = page.getByRole('menu', { name: 'Rang' });
  await expect(menu.getByRole('menuitemradio')).toHaveCount(4);
  for (const n of NAMES) await expect(menu.getByRole('menuitemradio', { name: new RegExp(`^${n}`) })).toBeVisible();
  await expect(menu.getByRole('menuitemradio', { name: /^Avto/ })).toHaveAttribute('aria-checked', 'true');

  await menu.getByRole('menuitemradio', { name: /^Asal/ }).click();
  await expect(menu).toHaveCount(0);
  await expect(html).toHaveClass(/asal/);
  await expect(button).toHaveAccessibleName('Rang: Asal');

  await page.goto('/lidlar');
  await expect(html).toHaveClass(/asal/);
  await expect(page.getByRole('button', { name: 'Rang: Asal' })).toBeVisible();

  await page.getByRole('button', { name: /^Rang/ }).click();
  await page.getByRole('menuitemradio', { name: /^Tun/ }).click();
  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await expect(html).not.toHaveClass(/asal/);
  expect(errors).toEqual([]);
});

test('U29 the look menu works from the keyboard', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  const button = page.getByRole('button', { name: /^Rang/ });
  await button.focus();
  await page.keyboard.press('Enter');
  // Focus starts on the current choice ("Avto", the last one); Down wraps to the first.
  await expect(page.getByRole('menuitemradio', { name: /^Avto/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitemradio', { name: /^Muz/ })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveClass(/asal/);
  await expect(button).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu', { name: 'Rang' })).toHaveCount(0);
  await expect(button).toBeFocused();
});

test('U29 the customer card and the profile have the same choice', async ({ page }) => {
  await login(page);
  await page.goto('/profil');
  const group = page.getByRole('group', { name: 'Rang' });
  for (const n of NAMES) await expect(group.getByRole('button', { name: n })).toBeVisible();
  await group.getByRole('button', { name: 'Asal' }).click();
  await expect(group.getByRole('button', { name: 'Asal' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/lidlar?view=list');
  await page.locator('a[href^="/lid/"]:visible').first().click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(page.locator('html')).toHaveClass(/asal/);
  // A note being written survives a change of the look.
  const note = page.getByRole('textbox', { name: 'Ichki izoh' });
  await note.fill('Yozib turgan matnim');
  await page.getByRole('button', { name: /^Rang/ }).click();
  await page.getByRole('menuitemradio', { name: /^Tun/ }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(note).toHaveValue('Yozib turgan matnim');
});

for (const theme of ['light', 'asal', 'dark']) {
  test(`U29 no sideways scroll on a phone, and the card has the choice there too (${theme})`, async ({ page }) => {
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
    await page.getByRole('button', { name: /^Rang/ }).click();
    await expect(page.getByRole('menu', { name: 'Rang' })).toBeInViewport({ ratio: 1 });
  });
}

test('U29 one shape everywhere: soft panels, round buttons, a floating menu, no empty strip at the edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  const menu = page.getByRole('complementary', { name: 'Yon panel' });
  for (const path of ['/', '/vazifalar', '/analitika', '/profil', '/lidlar', '/lidlar?view=list']) {
    await page.goto(path);
    await expect(page.locator('main h1, header h1').first()).toBeVisible();
    // The menu is a panel of its own with air around it, and the current page is a filled button in it.
    const box = (await menu.boundingBox())!;
    expect(box.x, path).toBeGreaterThanOrEqual(8);
    expect(box.y, path).toBeGreaterThanOrEqual(8);
    // The main button is round, panels are soft and have no hard line in the light looks.
    const add = page.getByRole('button', { name: 'Yangi lid' }).first();
    expect(await add.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius)), path).toBeGreaterThan(18);
    const panels = await page
      .locator('main .shadow-card, main .ajr-dashboard-panel')
      .evaluateAll((els) =>
        els.map((el) => [parseFloat(getComputedStyle(el).borderTopLeftRadius), getComputedStyle(el).borderTopColor]),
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

test('U29 the page does not jump sideways when a dialog opens', async ({ page }) => {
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
