import { expect, login, test } from './helpers';

test('Sokin oq is shared by the work routes, but not by the focused customer card', async ({ page }) => {
  await page.setViewportSize({ width: 1672, height: 941 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await login(page);
  const side = page.getByRole('complementary', { name: 'Yon panel' });
  const skin = page.locator('[data-ajr-skin="sokin"]');
  const tokens = () => skin.evaluate((node) => {
    const s = getComputedStyle(node);
    return [s.getPropertyValue('--background').trim(), s.getPropertyValue('--primary').trim()];
  });
  for (const route of ['/', '/baza', '/vazifalar', '/analitika', '/lidlar']) {
    await page.goto(route);
    await expect(side).toBeVisible();
    await expect(side.getByRole('link', { name: 'AJR CRM' })).toBeVisible();
    expect(await tokens()).toEqual(['#fafbfc', '#1b49d0']);
  }
  await expect(page.getByRole('link', { name: 'Kanban', exact: true })).toHaveCSS('background-color', 'rgb(27, 73, 208)');
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Filtr' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: 'Ro‘yxat', exact: true }).click();
  await expect(page.getByRole('table')).toBeVisible();
  await page.getByRole('link', { name: 'Kanban', exact: true }).click();

  // Explicit dark choice wins; its switch is correct even when the OS already uses dark.
  await page.getByRole('button', { name: 'Tungi rejim' }).click();
  await expect(skin).toHaveCount(0);
  await page.getByRole('button', { name: 'Kunduzgi rejim' }).click();
  await expect(skin).toBeVisible();

  // Check that the focused card keeps the base light and dark palettes, not just missing a class.
  const card = page.locator('[data-kanban-board] [data-lead] button').first();
  await card.click();
  await expect(page).toHaveURL(/\/lid\//);
  await expect(side).toHaveCount(0);
  await expect(skin).toHaveCount(0);
  await expect(page.locator('.crm-history')).toBeVisible();
  const base = () => page.locator('[data-workspace-header="card"]').evaluate((node) => {
    const s = getComputedStyle(node);
    return [s.getPropertyValue('--background').trim(), s.getPropertyValue('--primary').trim(), s.fontFamily];
  });
  expect((await base()).slice(0, 2)).toEqual(['#e8eef5', '#0a7d8f']);
  expect((await base())[2]).toContain('Inter Variable');
  await page.evaluate(() => localStorage.setItem('theme', 'dark'));
  await page.reload();
  expect((await base()).slice(0, 2)).toEqual(['#071a2b', '#2cc7da']);
  expect((await base())[2]).toContain('Inter Variable');
});
