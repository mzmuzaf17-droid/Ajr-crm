// Backend plan step 3: analytics shows how long leads stay in each stage.
import { expect, login, test } from './helpers';

test('analytics: time in stage per stage', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/analitika');
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Etapda qancha turadi' }) });
  await expect(card.getByRole('columnheader', { name: 'Odatda (mediana)' })).toBeVisible();
  await expect(card.getByRole('row')).not.toHaveCount(1);
});
