// B1.2 (docs/loyiha.md 17): the courier's daily list — screen, totals, print view.
import { expect, login, test } from './helpers';

test('B1.2: an order handed to a courier today shows on the courier list with phone, address, sum and a print view', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Kuryerlar' });
  await box.getByLabel('Yangi kuryer ismi').fill('E2E Kuryer Botir');
  await box.getByLabel('Yangi kuryer telefoni').fill('90 700 00 08');
  await box.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(box.getByLabel('E2E Kuryer Botir: telefon')).toHaveValue('+998907000008');

  await login(page);
  // An operator does not have the courier list in the menu.
  await expect(page.getByRole('link', { name: 'Kuryerlar' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Kuryer Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 77 02');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Kids' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Kuryer Mijoz' })).toBeVisible();
  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  await page.getByLabel(/Jami summa/).fill('455000');
  await page.getByRole('dialog', { name: 'Buyurtma urish' }).getByLabel('Manzil').fill('Toshkent, Chilonzor 9');
  await page.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();
  const delivery = page.getByLabel('Yetkazish', { exact: true });
  await delivery.getByRole('button', { name: 'Kuryerga berish' }).click();
  await delivery.getByLabel('Kuryer').selectOption({ label: 'E2E Kuryer Botir' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Kuryerga berildi');

  await login(page, 'admin');
  await page.getByRole('link', { name: 'Kuryerlar' }).first().click();
  await expect(page.getByRole('heading', { name: 'Kuryer ro‘yxati' })).toBeVisible();
  await page.getByLabel('Kuryer').selectOption({ label: 'E2E Kuryer Botir' });
  await page.getByRole('button', { name: 'Ko‘rsatish' }).click();
  await expect(page).toHaveURL(/kuryer=/);
  const row = page.getByRole('row', { name: /E2E Kuryer Mijoz/ });
  await expect(row).toContainText('+998 97 555 77 02');
  await expect(row).toContainText('Toshkent, Chilonzor 9');
  await expect(row).toContainText('455 000 so‘m');
  await expect(row).toContainText('Kuryerga berildi');
  const totals = page.getByTestId('courier-day-totals');
  await expect(totals).toContainText('1 ta');
  await expect(totals).toContainText('455 000 so‘m');
  await expect(page.getByRole('row', { name: /Jami: 1 ta/ })).toContainText('455 000 so‘m');
  await expect(page.getByRole('button', { name: 'Chop etish' })).toBeVisible();

  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(wide, `${size.width}×${size.height}`).toBe(false);
  }

  // Print view: no menu, no filters, no buttons; a signature column for the courier.
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('navigation', { name: 'Asosiy menyu' }).first()).toBeHidden();
  await expect(page.getByRole('button', { name: 'Chop etish' })).toBeHidden();
  await expect(page.getByLabel('Yetkazish sanasi')).toBeHidden();
  await expect(page.getByRole('columnheader', { name: 'Imzo / izoh' })).toBeVisible();
  await page.emulateMedia({ media: 'screen' });

  // An operator cannot open the page directly.
  await login(page);
  await page.goto('/kuryerlar');
  await expect(page.getByRole('heading', { name: 'Kuryer ro‘yxati' })).toHaveCount(0);
  expect(errors).toEqual([]);
});
