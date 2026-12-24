// B1 (docs/loyiha.md 17): own couriers, delivery steps on the lead card, "Qayta aloqa" after a return.
import { cardTab, expect, login, placeOrder, step, talk, taskLines, test } from './helpers';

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

  await step(page, 'Zakaz').click();
  await placeOrder(page, { total: '390000', address: 'Toshkent, Yunusobod' });
  await cardTab(page, 'Zakazlar').click();

  const delivery = page.getByLabel('Yetkazish', { exact: true });
  await expect(page.getByTestId('delivery-state')).toHaveText('Yangi');
  await delivery.getByRole('button', { name: 'Kuryerga berish' }).click();
  await delivery.getByLabel('Kuryer').selectOption({ label: 'E2E Kuryer Olim' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByTestId('delivery-state')).toHaveText('Kuryerga berildi');
  await expect(delivery.getByText(/Kuryer: E2E Kuryer Olim · \+998907000007/)).toBeVisible();

  await delivery.getByRole('button', { name: 'Qaytdi' }).click();
  await delivery.getByLabel('Qaytish sababi').selectOption({ label: 'Uyda yo‘q' });
  await delivery.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByTestId('delivery-state')).toHaveText('Qaytdi');
  await expect(delivery.getByText('Sabab: Uyda yo‘q')).toBeVisible();
  // After the call it can go out again.
  await expect(delivery.getByRole('button', { name: 'Kuryerga berish' })).toBeVisible();
  // The talk tells the whole way, and the call to make is among the tasks.
  await cardTab(page, 'Umumiy chat').click();
  await expect(talk(page).getByText(/Kuryerga berildi.*E2E Kuryer Olim/)).toBeVisible();
  await expect(taskLines(page).filter({ hasText: /buyurtma qaytdi \(Uyda yo‘q\)/ })).toBeVisible();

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
