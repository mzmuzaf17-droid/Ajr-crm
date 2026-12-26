// B1, B1.4 (docs/loyiha.md 17): the way of an order. Operator → ROP → logistics → Uspeshka or Atkaz, each with only
// the buttons of their own turn.
import {
  allTasks,
  cardTab,
  expect,
  giveToCourier,
  login,
  newLeadCard,
  orderPath,
  orderRow,
  placeOrder,
  step,
  talk,
  taskLines,
  test,
} from './helpers';

const NAME = 'E2E Yo‘l Mijoz';
const COURIER = 'E2E Kuryer Olim';

test('B1.4: the ROP returns and confirms an order, the logistics marks Atkaz, sends it again and marks Uspeshka', async ({
  page,
}) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  await login(page, 'admin');
  await page.goto('/sozlamalar');
  const box = page.getByRole('region', { name: 'Kuryerlar' });
  await box.getByLabel('Yangi kuryer ismi').fill(COURIER);
  await box.getByLabel('Yangi kuryer telefoni').fill('90 700 00 07');
  await box.getByRole('button', { name: 'Qo‘shish' }).click();
  await expect(box.getByLabel(`${COURIER}: telefon`)).toHaveValue('+998907000007');

  // The operator writes the order and has nothing more to press.
  await login(page);
  await newLeadCard(page, NAME, '97 555 77 01', 'AJR Sedana Kids');
  const card = page.url();
  await step(page, 'Zakaz').click();
  await placeOrder(page, { qty: 2, total: '390000', address: 'Toshkent' });
  await expect(orderPath(page)).toContainText('ROP tasdiqlaydi');
  await expect(orderPath(page).getByRole('button')).toHaveCount(0);

  // The ROP sees it in the list and gives it back.
  await login(page, 'rop');
  await page
    .getByRole('link', { name: /Tasdiqlash/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Tasdiqlash' })).toBeVisible();
  const waiting = orderRow(page, NAME);
  await expect(waiting).toContainText('390 000 so‘m');
  await expect(waiting).toContainText('AJR Sedana Kids × 2');
  await waiting.getByRole('button', { name: 'Qaytarish' }).click();
  await waiting.getByLabel('Izoh').fill('Uy raqami yo‘q');
  await waiting.getByRole('button', { name: 'Manzil', exact: true }).click();
  await expect(waiting).toHaveCount(0);

  // The operator corrects it in the same window and sends it again.
  await login(page);
  await page.goto(card);
  await expect(orderPath(page)).toContainText('ROP qaytardi');
  await expect(orderPath(page)).toContainText('Uy raqami yo‘q');
  await allTasks(page, taskLines(page).filter({ hasText: 'ROP zakazni qaytardi: manzil' }));
  await orderPath(page).getByRole('button', { name: 'Tuzatish' }).click();
  const fix = page.getByRole('dialog', { name: 'Zakazni tuzatish' });
  await expect(fix.getByLabel('Manzil')).toHaveValue('Toshkent');
  await expect(fix.getByLabel(/^Narxi: /)).toHaveValue('390 000');
  await fix.getByLabel('Manzil').fill('Toshkent, Yunusobod 4, 12-uy');
  await fix.getByRole('button', { name: 'Tuzatdim, qayta yuborish' }).click();
  await expect(fix).toHaveCount(0);
  await expect(orderPath(page)).toContainText('ROP tasdiqlaydi');

  await login(page, 'rop');
  await page.goto('/tasdiqlash');
  await expect(waiting).toContainText('Yunusobod 4, 12-uy');
  await waiting.getByRole('button', { name: 'Tasdiqlash' }).click();
  await expect(waiting).toHaveCount(0);

  // The logistics: only its two pages, no client cards.
  await login(page, 'logistika');
  const menu = page.getByRole('navigation', { name: 'Asosiy menyu' }).first();
  await expect(menu.getByRole('link')).toHaveText(['Zakazlar', 'Kuryerlar']);
  for (const path of [
    '/',
    '/lidlar',
    '/vazifalar',
    '/analitika',
    '/tasdiqlash',
    '/sozlamalar',
    new URL(card).pathname,
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/zakazlar$/);
  }
  const row = orderRow(page, NAME);
  await expect(row).toContainText('+998 97 555 77 01');
  await expect(row.getByRole('link', { name: NAME, exact: true })).toHaveCount(0);
  await giveToCourier(row, COURIER);
  await expect(row).toHaveCount(0);
  await page.getByRole('link', { name: /^Kuryerda/ }).click();
  await expect(row).toContainText(`kuryer ${COURIER}`);
  await row.getByRole('button', { name: 'Atkaz' }).click();
  await row.getByRole('button', { name: 'Uyda yo‘q' }).click();
  await expect(row).toHaveCount(0);

  // It comes back to the operator with a call to make, and a notice that says why (B1.5).
  await login(page);
  await page
    .getByRole('button', { name: /^Xabarlar/ })
    .first()
    .click();
  await expect(page.getByRole('dialog', { name: 'Xabarlar' })).toContainText(`Atkaz: ${NAME}`);
  await expect(page.getByRole('dialog', { name: 'Xabarlar' })).toContainText('sabab: uyda yo‘q');
  await page.keyboard.press('Escape');
  await page.goto(card);
  await expect(orderPath(page)).toContainText('Uyda yo‘q');
  await allTasks(page, taskLines(page).filter({ hasText: /buyurtma qaytdi \(Uyda yo‘q\)/ }));
  await expect(talk(page).getByText(/Kuryerga berildi.*E2E Kuryer Olim/)).toBeVisible();

  // Out again; the client takes one of the two.
  await login(page, 'logistika');
  await page.getByRole('link', { name: /^Natija/ }).click();
  await expect(row).toContainText('Atkaz: uyda yo‘q');
  await giveToCourier(row, COURIER, 'Ertaga');
  await page.getByRole('link', { name: /^Kuryerda/ }).click();
  await row.getByRole('button', { name: 'Uspeshka' }).click();
  await expect(row).toContainText('390 000 so‘m olindimi?');
  await row.getByRole('button', { name: 'Bir qismini oldi' }).click();
  await row.getByRole('button', { name: 'Kamaytirish' }).click();
  await row.getByLabel('Olingan pul').fill('195000');
  await row.locator('[data-order-question]').getByRole('button', { name: 'Uspeshka' }).click();
  await expect(row).toHaveCount(0);

  await login(page);
  await page.goto('/lidlar');
  // B1.5: the card waits one day in "Zakaz", saying Uspeshka; then it moves to "Uspeshka" by itself.
  await expect(page.locator('[data-stage="confirmed"]')).toContainText(NAME);
  await expect(page.locator('[data-stage="confirmed"] [data-lead]').filter({ hasText: NAME })).toContainText(
    'Uspeshka',
  );
  await expect(page.locator('[data-stage="won"]')).not.toContainText(NAME);
  // The "Buyurtmalar" page shows it under Uspeshka with its whole way.
  await page.goto('/buyurtmalar?bolim=uspeshka');
  const order = page.locator('details[data-order]').filter({ hasText: NAME });
  await expect(order.locator('[data-order-step]')).toHaveText('Uspeshka');
  await order.locator('summary').click();
  await expect(order.getByRole('list', { name: 'Zakaz yo‘li' })).toContainText('Kuryerga berildi');
  await expect(order.getByRole('list', { name: 'Zakaz yo‘li' })).toContainText('bir qismini oldi');
  await page.goto(card);
  await expect(orderPath(page)).toContainText('195 000 so‘m olindi');
  await cardTab(page, 'Zakazlar').click();
  await expect(page.getByTestId('delivery-state')).toHaveText('Uspeshka');
  await expect(page.locator('[data-orders]')).toContainText('AJR Sedana Kids 1 / 2');

  // Nothing is cut or pushed sideways on the office screens and on a phone.
  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
    { width: 375, height: 740 },
  ]) {
    await page.setViewportSize(size);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(wide, `${size.width}×${size.height}`).toBe(false);
  }
  expect(errors).toEqual([]);
});
