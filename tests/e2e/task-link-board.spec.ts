import { expect, login, test } from './helpers';

test('adds a lead-linked task from Vazifalar and opens its matching card', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const create = page.getByRole('dialog', { name: 'Yangi lid' });
  await create.getByLabel('Mijoz ismi').fill('E2E Vazifaga Lid');
  await create.getByLabel('Telefon').fill('97 595 38 90');
  await create.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
  const cardPath = new URL(page.url()).pathname;

  await page.goto('/vazifalar');
  await page.getByRole('button', { name: 'Vazifa qo‘shish' }).click();
  const modal = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await expect(modal.getByRole('radio', { name: 'Shaxsiy' })).toBeChecked();
  await modal.getByRole('radio', { name: 'Lidga bog‘langan' }).check();
  await modal.getByLabel('Nima qilish kerak?').fill('E2E karta eslatmasi');
  await modal.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('kartasini tanlang');
  await modal.getByLabel('Lid yoki Baza kartasi').fill('E2E Vazifaga');
  await modal.getByRole('button', { name: /E2E Vazifaga Lid.*Lidlar/ }).click();
  await modal.getByRole('button', { name: 'Ertaga 10:00' }).click();
  await modal.getByRole('button', { name: 'Qo‘shish', exact: true }).click();
  await expect(modal).toHaveCount(0);
  const task = page.getByRole('article').filter({ hasText: 'E2E karta eslatmasi' });
  await expect(task).toBeVisible();
  await task.getByRole('button', { name: 'E2E Vazifaga Lid', exact: true }).click();
  await expect(page).toHaveURL(new RegExp(cardPath));
});
