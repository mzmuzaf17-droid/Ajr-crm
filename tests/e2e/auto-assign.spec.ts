// Backend plan step 4: the admin picks how new leads are assigned in a room.
import { expect, login, test } from './helpers';

test('admin sets a room to round robin and back to manual', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const mode = page.getByLabel('1-xona: yangi lidni kim oladi');
  await expect(mode).toHaveValue('manual');
  await mode.selectOption({ label: 'Navbat bilan' });
  const bar = page.getByRole('region', { name: 'Saqlanmagan o‘zgarishlar' });
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(mode).toHaveValue('round_robin');
  await mode.selectOption({ label: 'Qo‘lda' });
  await bar.getByRole('button', { name: 'Saqlash' }).click();
  await expect(bar).toHaveCount(0);
});
