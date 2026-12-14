// MVP step 4 (docs/loyiha.md 17): admin edits funnel stage names/order and loss reasons in Settings.
import { expect, login, test } from './helpers';

test('admin renames a stage with the one "Saqlash" and adds a loss reason', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const stages = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Voronka bosqichlari' }) });
  const names = stages.getByLabel('Bosqich nomi');
  await expect(names).toHaveCount(8);
  await expect(names.first()).toHaveValue('Yangi');
  await names.nth(1).fill('Qayta qo‘ng‘iroq');
  await page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' }).getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' })).toBeHidden();
  await page.reload();
  await expect(names.nth(1)).toHaveValue('Qayta qo‘ng‘iroq');

  const reasons = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Rad etish sabablari' }) });
  await reasons.getByLabel('Yangi rad etish sababi').fill('E2E Puli yo‘q');
  await reasons.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(reasons.getByLabel('Sabab nomi').last()).toHaveValue('E2E Puli yo‘q');
});
