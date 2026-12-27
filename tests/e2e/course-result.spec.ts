// B2.4, B2.5 (docs/loyiha.md 17): the answer of "Natija qo'ng'irog'i" and the new sale from "Qayta sotuv".
import type { Page } from '@playwright/test';
import {
  adminSends,
  allTasks,
  cardTab,
  expect,
  login,
  newLeadCard,
  nowTask,
  orderPath,
  placeOrder,
  queueRow,
  step,
  talk,
  taskLines,
  test,
} from './helpers';

/** A client whose order the courier has delivered; ends as the operator. Returns the address of the card. */
async function deliveredClient(page: Page, name: string, phone: string) {
  await login(page);
  await newLeadCard(page, name, phone, 'AJR Sedana Omega');
  await step(page, 'Zakaz').click();
  await placeOrder(page, { total: '400000', address: 'Toshkent, Chilonzor' });
  const card = page.url();
  await adminSends(page, 'Demo kuryer Anvar');
  await orderPath(page).getByRole('button', { name: 'Uspeshka' }).click();
  await orderPath(page).getByRole('button', { name: 'Ha, olindi' }).click();
  await expect(orderPath(page)).toContainText('400 000 so‘m olindi');
  await login(page);
  return card;
}
async function fits(page: Page) {
  for (const size of [
    { width: 1366, height: 768 },
    { width: 1920, height: 1080 },
  ]) {
    await page.setViewportSize(size);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false);
  }
}

test('B2.4: a complaint from the queue reaches the ROP and the report; the history does not have the words', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  const name = 'E2E Shikoyat Mijoz';
  const card = await deliveredClient(page, name, '97 555 88 31');

  await page.goto('/vazifalar?boshqa=1');
  await queueRow(page, name).filter({ hasText: 'Natija qo‘ng‘irog‘i' }).click();
  const now = nowTask(page);
  await expect(now.getByRole('heading', { name: 'Mijoz nima dedi?' })).toBeVisible();
  await expect(now.getByRole('button', { name: 'Bajarildi' })).toHaveCount(0);
  await fits(page);
  await now.getByRole('button', { name: 'Shikoyat bor' }).click();
  const dialog = page.getByRole('dialog', { name: `${name} → Shikoyat bor` });
  await expect(dialog.getByRole('button', { name: 'Saqlash' })).toBeDisabled();
  await dialog.getByLabel('Nimadan shikoyat qildi?').fill('Quti ochilgan ekan');
  await dialog.getByRole('button', { name: 'Saqlash' }).click();
  await expect(page.getByText('Shikoyat yozildi, ROPga vazifa tushdi')).toBeVisible();
  await expect(queueRow(page, name).filter({ hasText: 'Natija qo‘ng‘irog‘i' })).toHaveCount(0);

  await page.goto(card);
  await expect(talk(page)).not.toContainText('Quti ochilgan');
  await cardTab(page, 'Zakazlar').click();
  await expect(page.getByTestId('course-result')).toHaveText('Natija qo‘ng‘irog‘i: shikoyat bor. “Quti ochilgan ekan”');

  await login(page, 'rop');
  await page.goto('/vazifalar?boshqa=1');
  await expect(queueRow(page, name).filter({ hasText: 'Shikoyat: mijoz bilan gaplashing' })).toBeVisible();
  await page.goto('/analitika?bolim=batafsil');
  const list = page.getByRole('region', { name: 'Oxirgi shikoyatlar' });
  await expect(list).toContainText('Quti ochilgan ekan');
  await expect(list.getByRole('link', { name })).toBeVisible();
  await fits(page);
  expect(errors).toEqual([]);
});

test('B2.4, B2.5: the card asks for the answer; "Qayta sotuv" opens a new card in the Baza', async ({ page }) => {
  const name = 'E2E Qayta Mijoz';
  const card = await deliveredClient(page, name, '97 555 88 32');
  await page.goto(card);
  const line = taskLines(page).filter({ hasText: 'Natija qo‘ng‘irog‘i' });
  await allTasks(page, line);
  await line.getByRole('button', { name: 'Vazifani yopish' }).click();
  const form = page.getByRole('form', { name: /^Vazifani yopish: Natija/ });
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form.getByRole('alert')).toHaveText('Mijoz nima deganini tanlang');
  await form.getByRole('button', { name: 'Foyda bor' }).click();
  await form.getByRole('button', { name: 'Saqlash' }).click();
  await expect(form).toHaveCount(0);
  await expect(line).toHaveCount(0);

  await page.goto('/vazifalar?boshqa=1');
  await queueRow(page, name).filter({ hasText: 'Qayta sotuv: kurs' }).click();
  await nowTask(page).getByRole('button', { name: 'Qayta sotuvni boshlash' }).click();
  await expect(page).toHaveURL(/\/lid\/[0-9a-f-]{36}/);
  expect(page.url()).not.toBe(card);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(step(page, 'Yangi')).toHaveAttribute('aria-current', 'step');

  await page.goto('/vazifalar?boshqa=1');
  await expect(queueRow(page, name).filter({ hasText: 'Qayta sotuv: kurs' })).toHaveCount(0);
});
