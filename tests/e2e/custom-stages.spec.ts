// B2: the admin adds a funnel stage; an operator moves a lead into it (date + task), then it is switched off.
import { expect, login, test } from './helpers';

test('admin adds a stage; the card uses it like "Qayta aloqa"', async ({ page }) => {
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const card = page.locator('section').filter({ hasText: 'Voronka bosqichlari' });
  await card.getByLabel('Yangi bosqich nomi').fill('E2E Narx so‘radi');
  await card.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(card.getByRole('button', { name: 'O‘chirish: E2E Narx so‘radi' })).toBeVisible();

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Yangi bosqich');
  await dialog.getByLabel('Telefon').fill('97 555 62 63');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Yangi bosqich' })).toBeVisible();
  const stage = page.locator('[data-stage-trigger]');
  await stage.click();
  await page
    .getByRole('listbox', { name: 'Etapni tanlash' })
    .getByRole('option', { name: /E2E Narx so‘radi/ })
    .click();
  await page.getByRole('button', { name: 'Saqlash', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('E2E Narx so‘radi');
  await expect(stage).toContainText('E2E Narx so‘radi');
  const leadUrl = page.url();

  // While a lead sits in it, the stage cannot be switched off.
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await card.getByRole('button', { name: 'O‘chirish: E2E Narx so‘radi' }).click();
  await expect(card.getByText(/ochiq lid bor/)).toBeVisible();

  // Clean up so later tests still see 8 stages: move the lead out, then switch the stage off.
  await login(page);
  await page.goto(leadUrl);
  await stage.click();
  await page
    .getByRole('listbox', { name: 'Etapni tanlash' })
    .getByRole('option', { name: /Aloqa o‘rnatilmadi/ })
    .click();
  await expect(stage).toContainText('Aloqa o‘rnatilmadi');
  await login(page, 'admin');
  await page.goto('/sozlamalar');
  await card.getByRole('button', { name: 'O‘chirish: E2E Narx so‘radi' }).click();
  await expect(card.getByRole('button', { name: 'Yoqish: E2E Narx so‘radi' })).toBeVisible();
});
