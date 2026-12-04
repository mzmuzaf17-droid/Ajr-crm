import { expect, login, test } from './helpers';

test('lead card completes a manual task and records a call result separately', async ({ page }) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const createLead = page.getByRole('dialog', { name: 'Yangi lid' });
  await createLead.getByLabel('Mijoz ismi').fill('E2E Kartada Vazifa');
  await createLead.getByLabel('Telefon').fill('97 500 06 98');
  await createLead.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Kartada Vazifa' })).toBeVisible();

  const next = page.getByRole('region', { name: 'Keyingi qadam' });
  await expect(next.getByRole('button', { name: 'Natijani belgilash' })).toBeVisible();
  await expect(next.getByRole('button', { name: 'Bajarildi', exact: true })).toHaveCount(0);

  await next.getByRole('button', { name: 'Vazifa', exact: true }).click();
  const createTask = page.getByRole('dialog', { name: 'Yangi vazifa' });
  await createTask.getByLabel('Nima qilish kerak?').fill('E2E Qadoqni tekshirish');
  await createTask.getByRole('button', { name: 'Saqlash', exact: true }).click();
  const select = next.getByLabel('Ochiq vazifani tanlash');
  const manualId = await select.getByRole('option', { name: /E2E Qadoqni tekshirish/ }).getAttribute('value');
  await select.selectOption(manualId!);
  await next.getByRole('button', { name: 'Bajarildi', exact: true }).press('Enter');
  await expect(next.getByRole('status')).toHaveText('Vazifa bajarildi.');
  await expect(next.getByRole('button', { name: 'Natijani belgilash' })).toBeVisible();

  await next.getByRole('button', { name: 'Natijani belgilash' }).press('Enter');
  const stages = page.getByRole('listbox', { name: 'Etapni tanlash' });
  await expect(stages).toBeVisible();
  await stages.getByRole('option', { name: /Ko‘tarmadi/ }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saqlandi' })).toContainText('Ko‘tarmadi');
  await page.reload();
  await expect(next.getByText('E2E Qadoqni tekshirish')).toHaveCount(0);
  await expect(next.getByRole('button', { name: 'Natijani belgilash' })).toBeVisible();
});
