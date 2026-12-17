// MVP step 4 (docs/loyiha.md 17): admin edits funnel stage names/order and loss reasons in Settings.
import { expect, login, test } from './helpers';

test('admin renames a stage (shown on the board) and adds a loss reason', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const stages = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Voronka bosqichlari' }) });
  const names = stages.getByLabel('Bosqich nomi', { exact: true });
  await expect(names).toHaveCount(8);
  await expect(names.first()).toHaveValue('Yangi');
  const save = async () => {
    await page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' }).getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' })).toBeHidden();
  };
  // "Muvaffaqiyatli" (7th): no other test looks for it by name.
  await expect(names.nth(6)).toHaveValue('Muvaffaqiyatli');
  await names.nth(6).fill('Yetkazildi');
  await save();
  await page.reload();
  await expect(names.nth(6)).toHaveValue('Yetkazildi');
  // The new name shows on the board at once.
  await page.goto('/lidlar');
  await expect(page.getByRole('region', { name: 'Yetkazildi', exact: true })).toBeVisible();
  await page.goto('/sozlamalar');
  await names.nth(6).fill('Muvaffaqiyatli');
  await save();

  const reasons = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Rad etish sabablari' }) });
  await reasons.getByLabel('Yangi rad etish sababi').fill('E2E Puli yo‘q');
  await reasons.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(reasons.getByLabel('Sabab nomi').last()).toHaveValue('E2E Puli yo‘q');
});
