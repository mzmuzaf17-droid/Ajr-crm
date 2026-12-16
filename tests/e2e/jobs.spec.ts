// Backend plan step 1: admin sees the background jobs (outbox).
import { expect, login, test } from './helpers';

test('admin opens Fon ishlari from Settings; an operator cannot', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await page.getByRole('link', { name: 'Fon ishlari' }).click();
  await expect(page.getByRole('heading', { name: 'Fon ishlari' })).toBeVisible();

  await login(page);
  await page.goto('/sozlamalar/fon');
  await expect(page.getByRole('heading', { name: 'Fon ishlari' })).toHaveCount(0);
});
