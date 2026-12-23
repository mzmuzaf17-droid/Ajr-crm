// B1 (docs/loyiha.md 17): own couriers, delivery steps on the lead card, "Qayta aloqa" after a return.
import { expect, login, test } from './helpers';

test('B1: admin adds a courier; the operator sends a Zakaz with a courier, it comes back, a call-back task appears', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Kuryerlar' });
  await expect(box.getByRole('heading', { name: 'Kuryerlar' })).toBeVisible();
  await box.getByLabel('Yangi kuryer ismi').fill('E2E Kuryer Olim');
  await box.getByLabel('Yangi kuryer telefoni').fill('90 700 00 07');
  await box.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(box.getByLabel('E2E Kuryer Olim: telefon')).toHaveValue('+998907000007');

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Yetkazish Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 77 01');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Kids' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Yetkazish Mijoz' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  await page.getByLabel(/Jami summa/).fill('390000');
  await page.getByRole('dialog', { name: 'Buyurtma urish' }).getByLabel('Manzil').fill('Toshkent, Yunusobod');
  await page.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();

  const delivery = page.getByLabel('Yetkazish', { exact: true });
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Kuryerga berilmagan');
  await delivery.getByRole('button', { name: 'Kuryerga berish' }).click();
  await delivery.getByLabel('Kuryer').selectOption({ label: 'E2E Kuryer Olim' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Kuryerga berildi');
  await expect(delivery.getByText(/Kuryer: E2E Kuryer Olim · \+998907000007/)).toBeVisible();
  await expect(page.getByText(/Yetkazish: Kuryerga berildi · kuryer E2E Kuryer Olim/)).toBeVisible();

  await delivery.getByRole('button', { name: 'Qaytdi' }).click();
  await delivery.getByLabel('Qaytish sababi').selectOption({ label: 'Uyda yo‘q' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Qaytdi');
  await expect(delivery.getByText('Sabab: Uyda yo‘q')).toBeVisible();
  await expect(page.getByText('Qayta aloqa: buyurtma qaytdi (Uyda yo‘q)').first()).toBeVisible();
  // After the call it can go out again.
  await expect(delivery.getByRole('button', { name: 'Kuryerga berish' })).toBeVisible();

  // Nothing is cut or pushed sideways on the common office screens.
  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(wide, `${size.width}×${size.height}`).toBe(false);
  }
  expect(errors).toEqual([]);
});
