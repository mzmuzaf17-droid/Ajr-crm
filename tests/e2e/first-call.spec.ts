// B4.2, B4.3 (docs/loyiha.md 17): the first call in 15 working minutes; advice to take the money first.
import { cardTab, clientPane, expect, login, newLeadCard, orderWindow, placeOrder, step, test } from './helpers';

test('B4.2: Analitika shows who called new leads in time; the rows add up to the total', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await login(page, 'rop');
  await page.goto('/analitika?davr=30');
  const box = page.getByRole('region', { name: 'Birinchi qo‘ng‘iroq: 15 daqiqada' });
  await expect(box.locator('[data-first-call="Dilnoza Karimova"]')).toBeVisible();
  const n = (cell: number) =>
    box
      .locator('tbody [data-first-call]')
      .evaluateAll((rows, i) => rows.reduce((s, r) => s + Number(r.children[i]!.textContent), 0), cell);
  const total = box.locator('tfoot [data-first-call="Jami"] td');
  for (const cell of [1, 2, 3]) await expect(total.nth(cell)).toHaveText(String(await n(cell)));
  expect(errors).toEqual([]);
});

test('B4.3: after the third returned order the card and the order window advise to take the money first', async ({
  page,
}) => {
  test.slow();
  await login(page);
  const advice = clientPane(page).getByRole('note', { name: 'Oldindan to‘lov' });
  for (let i = 1; i <= 3; i++) {
    await newLeadCard(page, 'E2E Qaytaruvchi', '97 555 43 03', 'AJR Sedana Men');
    await expect(advice).toHaveCount(0);
    await step(page, 'Zakaz').click();
    await expect(orderWindow(page).getByRole('note', { name: 'Oldindan to‘lov' })).toHaveCount(0);
    await placeOrder(page, { total: '400000' });
    await cardTab(page, 'Zakazlar').click();
    const delivery = page.getByLabel('Yetkazish', { exact: true });
    await delivery.getByRole('button', { name: 'Kuryerga berish' }).click();
    await delivery.getByLabel('Kuryer').selectOption({ label: 'Demo kuryer Anvar' });
    await delivery.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByTestId('delivery-state')).toHaveText('Kuryerga berildi');
    await delivery.getByRole('button', { name: 'Qaytdi' }).click();
    await delivery.getByLabel('Qaytish sababi').selectOption({ label: 'Rad etdi' });
    await delivery.getByRole('button', { name: 'Saqlash' }).click();
    await expect(page.getByTestId('delivery-state')).toHaveText('Qaytdi');
    await page.goto('/vazifalar');
  }
  await newLeadCard(page, 'E2E Qaytaruvchi', '97 555 43 03', 'AJR Sedana Men');
  await expect(advice).toContainText('3 ta buyurtmasi qaytgan. Oldindan to‘lov oling.');
  await step(page, 'Zakaz').click();
  await expect(orderWindow(page).getByRole('note', { name: 'Oldindan to‘lov' })).toContainText('3 ta');
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/zakaz-oldindan-tolov.png` });
  // Advice, not a block.
  await placeOrder(page, { total: '400000' });
});
