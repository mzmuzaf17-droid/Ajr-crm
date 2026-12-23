// B2.1 (docs/loyiha.md 17): "1 dona necha kun" per product; after delivery the card shows the course end,
// and the operator gets "Natija qo'ng'irog'i" and "Qayta sotuv" tasks.
import { expect, login, test } from './helpers';

test('B2.1: admin sets course days; a delivered order shows the course end and the two follow-up tasks', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const days = page.getByLabel('AJR Sedana Omega: 1 dona necha kun');
  await expect(days).toHaveValue('30');
  await days.fill('20');
  await page.getByRole('button', { name: 'Saqlash', exact: true }).click();
  await page.reload();
  await expect(page.getByLabel('AJR Sedana Omega: 1 dona necha kun')).toHaveValue('20');

  // A courier for this test.
  const box = page.getByRole('region', { name: 'Kuryerlar' });
  await box.getByLabel('Yangi kuryer ismi').fill('E2E Kurs Kuryer');
  await box.getByLabel('Yangi kuryer telefoni').fill('90 700 00 21');
  await box.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(box.getByLabel('E2E Kurs Kuryer: telefon')).toHaveValue('+998907000021');

  await login(page);
  await page.getByRole('button', { name: 'Yangi lid qo‘shish' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Yangi lid' });
  await dialog.getByLabel('Mijoz ismi').fill('E2E Kurs Mijoz');
  await dialog.getByLabel('Telefon').fill('97 555 77 21');
  await dialog.getByLabel('Mahsulot').selectOption({ label: 'AJR Sedana Omega' });
  await dialog.getByRole('button', { name: 'Lidni qo‘shish' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Kurs Mijoz' })).toBeVisible();

  await page.getByRole('button', { name: /O‘zgartirish/ }).click();
  await page.getByRole('option', { name: /^Zakaz/ }).click();
  await page.getByLabel(/Jami summa/).fill('400000');
  await page.getByRole('dialog', { name: 'Buyurtma urish' }).getByLabel('Manzil').fill('Toshkent, Chilonzor');
  await page.getByRole('button', { name: 'Zakazni tasdiqlash' }).click();

  const delivery = page.getByLabel('Yetkazish', { exact: true });
  await delivery.getByRole('button', { name: 'Kuryerga berish' }).click();
  await delivery.getByLabel('Kuryer').selectOption({ label: 'E2E Kurs Kuryer' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Kuryerga berildi');
  await delivery.getByRole('button', { name: 'Yetkazildi (pul olindi)' }).click();
  await expect(delivery.getByTestId('delivery-state')).toHaveText('Yetkazildi');

  // 1 dona × 20 kun from today (Tashkent).
  const end = new Date(Date.now() + 5 * 3600_000 + 20 * 86400_000);
  const dd = String(end.getUTCDate()).padStart(2, '0');
  const mm = String(end.getUTCMonth() + 1).padStart(2, '0');
  await expect(delivery.getByTestId('course-end')).toHaveText(new RegExp(`^Kurs tugashi: ${end.getUTCDate()}-`));
  await expect(
    page.getByText(`Qayta sotuv: kurs ${dd}.${mm}.${end.getUTCFullYear()} da tugaydi`).first(),
  ).toBeVisible();
  await expect(page.getByText('Natija qo‘ng‘irog‘i: foyda bormi, shikoyat bormi').first()).toBeVisible();
  await expect(page.getByText(/Yetkazish: Yetkazildi · kurs \d+-\S+ gacha/)).toBeVisible();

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
