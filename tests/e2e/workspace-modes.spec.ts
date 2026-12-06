import { expect, login, test } from './helpers';

test('Desktop workspace changes theme without losing page or preference', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await login(page);
  await page.goto('/lidlar');
  const workspace = page.locator('.ajr-dual-workspace');
  const menu = page.getByRole('complementary', { name: 'Yon panel' });
  await expect(workspace).toHaveCSS('background-color', 'rgb(245, 247, 250)');
  await expect(menu).toHaveCSS('background-color', 'rgb(252, 253, 255)');
  await page.getByRole('button', { name: 'Tungi rejim' }).click();
  await expect(page).toHaveURL(/\/lidlar$/);
  await expect(workspace).toHaveCSS('background-color', 'rgb(22, 32, 48)');
  await expect(menu).toHaveCSS('background-color', 'rgb(17, 27, 41)');
  await page.reload();
  await expect(workspace).toHaveCSS('background-color', 'rgb(22, 32, 48)');
  await page.goto('/');
  await expect(page.locator('.ajr-report-dashboard')).toHaveCSS('background-color', 'rgb(22, 32, 48)');
  await expect(page.locator('.ajr-dashboard-panel').first()).toHaveCSS('background-color', 'rgb(30, 43, 61)');
  await expect(page.locator('[data-dashboard-trend] circle').first()).toHaveCSS('stroke', 'rgb(138, 186, 255)');
  await page.getByRole('button', { name: 'Kunduzgi rejim' }).click();
  await expect(page.locator('.ajr-dashboard-panel').first()).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(workspace).toHaveCSS('background-color', 'rgb(245, 247, 250)');
});

test('Global keyboard palette opens the existing overdue queue and returns focus on Escape', async ({ page }) => {
  await login(page);
  const trigger = page.getByRole('button', { name: 'Qidirish (Ctrl K)' });
  await trigger.focus();
  await page.keyboard.press('Control+k');
  const dialog = page.getByRole('dialog', { name: 'Lid qidirish' });
  const query = dialog.getByRole('combobox');
  await expect(query).toBeFocused();
  await expect(dialog.getByRole('option', { name: /Kechikkan lidlar/ })).toBeVisible();
  await query.press('Escape');
  await expect(trigger).toBeFocused();
  await page.keyboard.press('Control+k');
  await expect(query).toBeFocused();
  for (let i = 1; i <= 5; i++) {
    await page.keyboard.press('ArrowDown');
    await expect(query).toHaveAttribute('aria-activedescendant', `cmd-shortcut-${i}`);
  }
  await expect(dialog.getByRole('option', { name: /Kechikkan lidlar/ })).toHaveAttribute('aria-selected', 'true');
  await query.press('Enter');
  await expect(page).toHaveURL(/\/lidlar\?navbat=kechikkan&view=list$/);
  await expect(dialog).toBeHidden();
  await page.getByRole('button', { name: 'Filtr', exact: true }).click();
  await expect(
    page.getByRole('navigation', { name: 'Ish navbati' }).getByRole('link', { name: /Kechikkan/ }),
  ).toHaveAttribute('aria-current', 'page');
});
