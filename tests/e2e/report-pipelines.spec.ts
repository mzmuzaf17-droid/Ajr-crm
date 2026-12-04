import { expect, login, test } from './helpers';

test('analytics switches pipeline without losing report filters', async ({ page }) => {
  await login(page);
  await page.goto('/analitika?davr=hafta&vaqt=sotuv');
  const sections = page.getByRole('group', { name: 'Hisobot bo‘limi' });
  await expect(sections.getByRole('link', { name: 'Hammasi' })).toHaveAttribute('aria-current', 'page');
  await sections.getByRole('link', { name: 'Baza' }).press('Enter');
  await expect(page).toHaveURL(/bolim=baza/);
  await expect(page).toHaveURL(/davr=hafta/);
  await expect(page.getByRole('link', { name: 'Sotuv %' })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByText('Ochilgan kartalar', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Ko‘rsatish' }).click();
  await expect(page).toHaveURL(/dan=\d{4}-\d{2}-\d{2}/);
  await expect(page).toHaveURL(/bolim=baza/);
  await sections.getByRole('link', { name: 'Lidlar' }).click();
  await expect(page).toHaveURL(/bolim=lidlar/);
  await expect(page).toHaveURL(/dan=\d{4}-\d{2}-\d{2}/);
  await expect(page.getByText('Kelgan lidlar', { exact: true })).toBeVisible();
  await page.goto('/analitika?dan=2026-02-31&gacha=2026-03-04&bolim=baza&manba=------------------------------------');
  await expect(page.getByText('Sana oralig‘i noto‘g‘ri', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Analitika' })).toBeVisible();
});
