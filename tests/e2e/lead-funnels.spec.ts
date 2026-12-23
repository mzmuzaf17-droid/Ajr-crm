import { expect, login, test } from './helpers';

/** docs/loyiha.md, U29: one "Lidlar" section with two funnels (Lidlar and Baza) switched inside the board. */

test('U29: the menu has one section; Lidlar and Baza are switched on the board', async ({ page }) => {
  await login(page);
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' });
  await expect(menu.getByRole('link', { name: 'Baza', exact: true })).toHaveCount(0);
  const section = menu.locator('a[href="/lidlar"]');
  await section.click();
  await expect(page).toHaveURL(/\/lidlar$/);

  const funnels = page.getByRole('navigation', { name: 'Voronka' });
  const leads = funnels.getByRole('link', { name: 'Lidlar', exact: true });
  const baza = funnels.getByRole('link', { name: 'Baza', exact: true });
  await expect(leads).toHaveAttribute('aria-current', 'page');
  await expect(baza).not.toHaveAttribute('aria-current', 'page');

  await baza.click();
  await expect(page).toHaveURL(/\/baza$/);
  await expect(baza).toHaveAttribute('aria-current', 'page');
  await expect(leads).not.toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('heading', { name: 'Baza', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Bazaga mijoz qo‘shish' })).toBeVisible();
  // Still the same section in the menu, also on the old buyers' list inside Baza.
  await expect(section).toHaveAttribute('aria-current', 'page');
  await page.goto('/baza/xaridorlar');
  await expect(section).toHaveAttribute('aria-current', 'page');
});

test('U29: switching the funnel keeps the view and the search, not the other filters', async ({ page }) => {
  await login(page);
  await page.goto('/lidlar?view=list&q=998&etap=refused&navbat=kechikkan');
  const funnels = page.getByRole('navigation', { name: 'Voronka' });
  await funnels.getByRole('link', { name: 'Baza', exact: true }).click();
  await expect(page).toHaveURL(/\/baza\?view=list&q=998$/);
  await expect(page.getByRole('link', { name: 'Ro‘yxat', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByPlaceholder('Ism yoki telefon')).toHaveValue('998');
  await funnels.getByRole('link', { name: 'Lidlar', exact: true }).click();
  await expect(page).toHaveURL(/\/lidlar\?view=list&q=998$/);
});

test('U29: the switch fits a phone, with targets big enough for a finger', async ({ page }) => {
  await login(page);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/lidlar');
    const funnels = page.getByRole('navigation', { name: 'Voronka' });
    for (const name of ['Lidlar', 'Baza']) {
      const link = funnels.getByRole('link', { name, exact: true });
      await expect(link).toBeInViewport({ ratio: 1 });
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(32);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width + 1);
  }
});
