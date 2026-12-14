// MVP step 9 (docs/loyiha.md 17): Yangi → Tasdiqlandi (ROP) → Kuryerga topshirildi → Muvaffaqiyatli (logistics); the lead follows.
import { expect, login, test } from './helpers';

test('order path: operator creates, ROP approves, logistics hands to the courier and closes; the lead follows', async ({
  page,
}) => {
  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Buyurtma Yoli');
  await dialog.getByLabel('Telefon').fill('97 555 77 01');
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page).toHaveURL(/\/lid\//);
  const leadUrl = page.url();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Buyurtma/ }).click();
  await page.getByLabel(/Jami summa/).fill('400000');
  await page.getByLabel('Kurs kunlari').fill('30');
  await page.getByRole('button', { name: 'Buyurtma berish' }).click();
  const panel = page.getByRole('group', { name: 'Buyurtma holati' });
  await expect(panel).toContainText('Yangi — bajarildi');
  await expect(panel).toContainText('Tasdiqlandi — hali emas');
  // The operator only sees the panel.
  await expect(panel.getByRole('button')).toHaveCount(0);

  await login(page, 'rop');
  await page.goto(leadUrl);
  await panel.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(panel).toContainText('Tasdiqlandi — bajarildi');
  await expect(panel).toContainText('Bobur Aliyev');

  await login(page, 'logistika');
  const row = page.locator('tbody tr', { hasText: 'E2E Buyurtma Yoli' });
  const box = row.locator('xpath=following-sibling::tr[1]').getByRole('group', { name: 'Buyurtma holati' });
  await box.getByRole('button', { name: 'Kuryerga topshirish' }).click();
  await expect(box.getByRole('alert')).toHaveText('Kuryerni tanlang');
  await box.getByLabel('Kuryer').selectOption({ label: 'Jasur Kuryer' });
  await box.getByRole('button', { name: 'Kuryerga topshirish' }).click();
  await expect(box).toContainText('Kuryerga topshirildi — bajarildi');
  await expect(row).toContainText('Jasur Kuryer');
  await box.getByRole('button', { name: 'Muvaffaqiyatli' }).click();
  await expect(box).toContainText('Muvaffaqiyatli — bajarildi');

  await login(page, 'kuryer');
  await expect(page.locator('tbody tr', { hasText: 'E2E Buyurtma Yoli' })).toBeVisible();

  await login(page);
  await page.goto(leadUrl);
  await expect(page.getByRole('button', { name: /Muvaffaqiyatli/ }).first()).toBeVisible();
  await expect(page.getByText(/Buyurtma: Tasdiqlandi/)).toBeVisible();
});
