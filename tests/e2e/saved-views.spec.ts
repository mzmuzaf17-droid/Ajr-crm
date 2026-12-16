// Backend plan step 6: save the current filter under a name, open it later, delete it.
import { expect, login, test } from './helpers';

test('operator saves a filter as a view, opens it, deletes it', async ({ page }) => {
  await login(page, 'operator');
  await page.goto('/lidlar?view=list&etap=new');
  await page.getByRole('button', { name: 'Filtr' }).click();
  const box = page.getByRole('dialog', { name: 'Filtr' });
  await box.getByText('Ko‘rinishlar').click();
  await box.getByLabel('Ko‘rinish nomi').fill('Yangilar ro‘yxati');
  await box.getByRole('button', { name: 'Saqlash' }).click();
  const views = box.getByRole('group', { name: 'Ko‘rinishlar' });
  await expect(views.getByRole('button', { name: 'Yangilar ro‘yxati', exact: true })).toBeVisible();

  await page.goto('/lidlar');
  await page.getByRole('button', { name: 'Filtr' }).click();
  await views.getByRole('button', { name: 'Yangilar ro‘yxati', exact: true }).click();
  await expect(page).toHaveURL(/\/lidlar\?view=list&etap=new$/);

  await page.getByRole('button', { name: 'Filtr' }).click();
  await views.getByRole('button', { name: 'O‘chirish: Yangilar ro‘yxati' }).click();
  await expect(views.getByRole('button', { name: 'Yangilar ro‘yxati', exact: true })).toBeHidden();
});
