// B2.1 (docs/loyiha.md 17): "1 dona necha kun" per product; after delivery the card shows the course end,
// and the operator gets "Natija qo'ng'irog'i" and "Qayta sotuv" tasks.
import {
  adminSends,
  allTasks,
  cardTab,
  expect,
  login,
  orderPath,
  placeOrder,
  step,
  talk,
  taskLines,
  test,
} from './helpers';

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

  await step(page, 'Zakaz').click();
  await placeOrder(page, { total: '400000', address: 'Toshkent, Chilonzor' });
  const card = page.url();
  await adminSends(page, 'E2E Kurs Kuryer');
  await orderPath(page).getByRole('button', { name: 'Uspeshka' }).click();
  await orderPath(page).getByRole('button', { name: 'Ha, olindi' }).click();
  await expect(orderPath(page)).toContainText('400 000 so‘m olindi');

  await login(page);
  await page.goto(card);
  await cardTab(page, 'Zakazlar').click();
  await expect(page.getByTestId('delivery-state')).toHaveText('Uspeshka');

  // 1 dona × 20 kun from today (Tashkent).
  const end = new Date(Date.now() + 5 * 3600_000 + 20 * 86400_000);
  const dd = String(end.getUTCDate()).padStart(2, '0');
  const mm = String(end.getUTCMonth() + 1).padStart(2, '0');
  await expect(page.getByTestId('course-end')).toHaveText(new RegExp(`^Kurs tugashi: ${end.getUTCDate()}-`));
  await cardTab(page, 'Umumiy chat').click();
  await allTasks(
    page,
    taskLines(page).filter({ hasText: `Qayta sotuv: kurs ${dd}.${mm}.${end.getUTCFullYear()} da tugaydi` }),
  );
  await expect(taskLines(page).filter({ hasText: 'Natija qo‘ng‘irog‘i: foyda bormi, shikoyat bormi' })).toBeVisible();
  await expect(talk(page).getByText(/Uspeshka.*kurs \d+-\S+ gacha/)).toBeVisible();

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
